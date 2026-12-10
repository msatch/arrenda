import { Aspects, CfnOutput, Stack, StackProps, Tags } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { ResourceNameTagger } from './aspects/resource-name-tagger';
import { StageConfig } from './config/stage-config';
import { BackendConstruct } from './constructs/backend-construct';
import { DataConstruct } from './constructs/data-construct';
import { FrontendConstruct } from './constructs/frontend-construct';
import { NetworkConstruct } from './constructs/network-construct';
import { StorageConstruct } from './constructs/storage-construct';

export interface ArrendaStackProps extends StackProps {
  readonly config: StageConfig;
}

/**
 * Single consolidated AWS CDK Stack (`arrenda-stack-${stage}`) for Arrendatario Express.
 *
 * Composes five modular constructs (`Network`, `Data`, `Storage`, `Backend`, `Frontend`)
 * and applies `ResourceNameTagger` so every taggable CloudFormation resource carries
 * `"Name": "arrenda-stack-{resource_name}"`.
 */
export class ArrendaStack extends Stack {
  public readonly network: NetworkConstruct;
  public readonly data: DataConstruct;
  public readonly storage: StorageConstruct;
  public readonly backend: BackendConstruct;
  public readonly frontend: FrontendConstruct;

  constructor(scope: Construct, id: string, props: ArrendaStackProps) {
    super(scope, id, props);

    const { config } = props;

    this.network = new NetworkConstruct(this, 'Network', { config });

    this.data = new DataConstruct(this, 'Data', {
      config,
      vpc: this.network.vpc,
      rdsSecurityGroup: this.network.rdsSecurityGroup,
    });

    this.storage = new StorageConstruct(this, 'Storage', { config });

    this.backend = new BackendConstruct(this, 'Backend', {
      config,
      stateTable: this.data.stateTable,
      applicantDocsBucket: this.storage.applicantDocsBucket,
      fichasBucket: this.storage.fichasBucket,
      vpc: this.network.vpc,
      lambdaSecurityGroup: this.network.lambdaSecurityGroup,
    });

    this.frontend = new FrontendConstruct(this, 'Frontend', {
      config,
      httpApi: this.backend.httpApi,
    });

    // Exact top-level stack outputs consumed by GitHub Actions CI/CD
    new CfnOutput(this, 'CloudFrontUrl', {
      value: `https://${this.frontend.distribution.distributionDomainName}`,
      description: 'CloudFront distribution HTTPS URL',
    });

    new CfnOutput(this, 'CloudFrontDistributionId', {
      value: this.frontend.distribution.distributionId,
      description: 'CloudFront distribution ID for CI/CD invalidations',
    });

    new CfnOutput(this, 'FrontendBucketName', {
      value: this.frontend.frontendAssetsBucket.bucketName,
      description: 'Frontend assets S3 bucket name for CI/CD sync',
    });

    // Automatically tag every taggable resource with "Name": "arrenda-stack-{resource_name}"
    Aspects.of(this).add(new ResourceNameTagger());

    Tags.of(this).add('Project', 'arrenda');
    Tags.of(this).add('Stage', config.stage);
    Tags.of(this).add('ManagedBy', 'CDK');
  }
}
