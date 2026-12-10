import { CfnOutput, Duration, SecretValue, Tags } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface DataConstructProps {
  readonly config: StageConfig;
  readonly vpc: ec2.IVpc;
  readonly rdsSecurityGroup: ec2.ISecurityGroup;
}

/**
 * Stateful data tier:
 * 1. Cheapest RDS PostgreSQL 16 (`db.t4g.micro`, Single-AZ, GP3 20-50GB, `rds.force_ssl = 1`).
 * 2. Pure SSM Parameter Store SecureString `/arrenda/{stage}/db/password` ($0 Secrets Manager).
 * 3. DynamoDB single-table (`PAY_PER_REQUEST`, GSI1, TTL).
 */
export class DataConstruct extends Construct {
  public readonly dbInstance: rds.DatabaseInstance;
  public readonly stateTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props: DataConstructProps) {
    super(scope, id);

    const { config, vpc, rdsSecurityGroup } = props;
    const dbName = 'arrenda';
    const dbUsername = 'arrenda_admin';

    const parameterGroup = new rds.ParameterGroup(this, 'Postgres16ParameterGroup', {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16,
      }),
      description: `PostgreSQL 16 parameter group for Arrendatario Express (${config.stage}) enforcing SSL`,
      parameters: {
        'rds.force_ssl': '1',
      },
    });
    Tags.of(parameterGroup).add('Name', 'arrenda-stack-postgres-params', {
      priority: 200,
    });

    this.dbInstance = new rds.DatabaseInstance(this, 'PostgresDb', {
      instanceIdentifier: `arrenda-${config.stage}-pg`,
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16,
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        ec2.InstanceSize.MICRO,
      ),
      vpc,
      vpcSubnets: {
        subnetType: config.privateRds
          ? ec2.SubnetType.PRIVATE_ISOLATED
          : ec2.SubnetType.PUBLIC,
      },
      securityGroups: [rdsSecurityGroup],
      multiAz: false,
      allocatedStorage: 20,
      maxAllocatedStorage: 50,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      databaseName: dbName,
      credentials: rds.Credentials.fromPassword(
        dbUsername,
        SecretValue.ssmSecure(`${config.ssmPrefix}/db/password`),
      ),
      parameterGroup,
      backupRetention: Duration.days(config.rdsBackupRetentionDays),
      deletionProtection: config.rdsDeletionProtection,
      removalPolicy: config.removalPolicy,
      publiclyAccessible: !config.privateRds,
    });
    Tags.of(this.dbInstance).add('Name', 'arrenda-stack-postgres', {
      priority: 200,
    });

    new ssm.StringParameter(this, 'DbHostParam', {
      parameterName: `${config.ssmPrefix}/db/host`,
      stringValue: this.dbInstance.dbInstanceEndpointAddress,
      description: 'RDS PostgreSQL endpoint host',
    });

    new ssm.StringParameter(this, 'DbPortParam', {
      parameterName: `${config.ssmPrefix}/db/port`,
      stringValue: this.dbInstance.dbInstanceEndpointPort,
      description: 'RDS PostgreSQL endpoint port',
    });

    new ssm.StringParameter(this, 'DbNameParam', {
      parameterName: `${config.ssmPrefix}/db/name`,
      stringValue: dbName,
      description: 'RDS PostgreSQL database name',
    });

    new ssm.StringParameter(this, 'DbUsernameParam', {
      parameterName: `${config.ssmPrefix}/db/username`,
      stringValue: dbUsername,
      description: 'RDS PostgreSQL master username',
    });

    this.stateTable = new dynamodb.Table(this, 'StateTable', {
      tableName: `arrenda-${config.stage}-state`,
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      partitionKey: {
        name: 'pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'sk',
        type: dynamodb.AttributeType.STRING,
      },
      timeToLiveAttribute: 'ttl',
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: config.dynamoPitr,
      },
      removalPolicy: config.removalPolicy,
    });
    Tags.of(this.stateTable).add('Name', 'arrenda-stack-state-table', {
      priority: 200,
    });

    this.stateTable.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: {
        name: 'gsi1pk',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'gsi1sk',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    new ssm.StringParameter(this, 'DynamoTableNameParam', {
      parameterName: `${config.ssmPrefix}/dynamodb/table-name`,
      stringValue: this.stateTable.tableName,
      description: 'DynamoDB single-table name for Arrendatario Express',
    });

    new CfnOutput(this, 'DbEndpoint', {
      value: this.dbInstance.dbInstanceEndpointAddress,
      description: 'RDS PostgreSQL endpoint',
    });

    new CfnOutput(this, 'StateTableName', {
      value: this.stateTable.tableName,
      description: 'DynamoDB state table name',
    });
  }
}
