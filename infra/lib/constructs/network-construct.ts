import { CfnOutput, Tags } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface NetworkConstructProps {
  readonly config: StageConfig;
}

/**
 * Cost-optimized VPC for Arrendatario Express.
 *
 * MVP Cost Control (`natGateways: 0`, `privateRds: false` in dev):
 * A single AWS NAT Gateway costs ~$32/month in idle hourly charges alone.
 * In `dev`, RDS runs in PUBLIC subnets with mandatory TLS (`rds.force_ssl = 1`)
 * so the Lambda outside the VPC connects at $0 networking cost.
 * In `prod` (`privateRds: true`, `natGateways: 1`), RDS moves to PRIVATE_ISOLATED
 * subnets and Lambda attaches to PRIVATE_WITH_EGRESS subnets.
 */
export class NetworkConstruct extends Construct {
  public readonly vpc: ec2.Vpc;
  public readonly lambdaSecurityGroup: ec2.SecurityGroup;
  public readonly rdsSecurityGroup: ec2.SecurityGroup;

  constructor(scope: Construct, id: string, props: NetworkConstructProps) {
    super(scope, id);

    const { config } = props;

    const subnetConfiguration: ec2.SubnetConfiguration[] = [
      {
        name: 'public',
        subnetType: ec2.SubnetType.PUBLIC,
        cidrMask: 24,
      },
      {
        name: 'isolated',
        subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
        cidrMask: 24,
      },
    ];

    if (config.natGateways > 0) {
      subnetConfiguration.push({
        name: 'private',
        subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
        cidrMask: 24,
      });
    }

    this.vpc = new ec2.Vpc(this, 'Vpc', {
      vpcName: `arrenda-${config.stage}-vpc`,
      maxAzs: 2,
      natGateways: config.natGateways,
      subnetConfiguration,
    });
    Tags.of(this.vpc).add('Name', 'arrenda-stack-vpc', { priority: 200 });

    this.lambdaSecurityGroup = new ec2.SecurityGroup(this, 'LambdaSecurityGroup', {
      vpc: this.vpc,
      securityGroupName: `arrenda-${config.stage}-lambda-sg`,
      description: 'Security group for Arrendatario Express Lambda functions',
      allowAllOutbound: true,
    });
    Tags.of(this.lambdaSecurityGroup).add('Name', 'arrenda-stack-lambda-sg', {
      priority: 200,
    });

    this.rdsSecurityGroup = new ec2.SecurityGroup(this, 'RdsSecurityGroup', {
      vpc: this.vpc,
      securityGroupName: `arrenda-${config.stage}-rds-sg`,
      description: 'Security group for Arrendatario Express RDS PostgreSQL',
      allowAllOutbound: false,
    });
    Tags.of(this.rdsSecurityGroup).add('Name', 'arrenda-stack-rds-sg', {
      priority: 200,
    });

    this.rdsSecurityGroup.addIngressRule(
      this.lambdaSecurityGroup,
      ec2.Port.tcp(5432),
      'Allow PostgreSQL access from Lambda security group',
    );

    if (!config.privateRds) {
      this.rdsSecurityGroup.addIngressRule(
        ec2.Peer.anyIpv4(),
        ec2.Port.tcp(5432),
        'MVP zero-NAT mode: allow TLS-enforced PostgreSQL (rds.force_ssl=1) from Lambda outside VPC',
      );
    }

    new CfnOutput(this, 'VpcId', {
      value: this.vpc.vpcId,
      description: 'Arrendatario Express VPC ID',
    });
  }
}
