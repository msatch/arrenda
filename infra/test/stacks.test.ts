import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ArrendaStack } from '../lib/arrenda-stack';
import { getStageConfig } from '../lib/config/stage-config';

function synthArrendaStack(stage: 'dev' | 'prod' = 'dev'): Template {
  const app = new cdk.App();
  const config = getStageConfig(stage, 'us-east-1', '123456789012');
  const stackName = `arrenda-stack-${stage}`;

  const stack = new ArrendaStack(app, stackName, {
    stackName,
    env: { account: config.account, region: config.region },
    config,
  });

  return Template.fromStack(stack);
}

describe('ArrendaStack (single stack — dev)', () => {
  const template = synthArrendaStack('dev');

  test('provisions cost-optimized VPC with 0 NAT Gateways and Name tag', () => {
    template.resourceCountIs('AWS::EC2::VPC', 1);
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.hasResourceProperties('AWS::EC2::VPC', {
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-vpc' },
        { Key: 'Project', Value: 'arrenda' },
      ]),
    });
  });

  test('enforces 30-day lifecycle expiration rule on applicant-docs bucket with Name tag', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      LifecycleConfiguration: {
        Rules: Match.arrayWith([
          Match.objectLike({
            Id: 'ley-21719-30-day-retention',
            Status: 'Enabled',
            ExpirationInDays: 30,
          }),
        ]),
      },
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-applicant-docs' },
      ]),
    });

    template.hasResourceProperties('AWS::S3::Bucket', {
      CorsConfiguration: {
        CorsRules: Match.arrayWith([
          Match.objectLike({
            AllowedMethods: Match.arrayWith(['PUT', 'GET', 'HEAD']),
            AllowedHeaders: ['*'],
            ExposedHeaders: ['ETag'],
          }),
        ]),
      },
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-fichas' },
      ]),
    });
  });

  test('provisions RDS PostgreSQL 16 db.t4g.micro with rds.force_ssl=1, SSM SecureString password, and Name tag', () => {
    template.resourceCountIs('AWS::SecretsManager::Secret', 0);

    template.hasResourceProperties('AWS::RDS::DBInstance', {
      DBInstanceClass: 'db.t4g.micro',
      Engine: 'postgres',
      EngineVersion: '16',
      StorageType: 'gp3',
      AllocatedStorage: '20',
      MaxAllocatedStorage: 50,
      MultiAZ: false,
      StorageEncrypted: true,
      PubliclyAccessible: true,
      MasterUserPassword: '{{resolve:ssm-secure:/arrenda/dev/db/password}}',
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-postgres' },
      ]),
    });

    template.hasResourceProperties('AWS::RDS::DBParameterGroup', {
      Parameters: {
        'rds.force_ssl': '1',
      },
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-postgres-params' },
      ]),
    });
  });

  test('provisions DynamoDB single table with PAY_PER_REQUEST, TTL, GSI1, and Name tag', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'arrenda-dev-state',
      BillingMode: 'PAY_PER_REQUEST',
      TimeToLiveSpecification: {
        AttributeName: 'ttl',
        Enabled: true,
      },
      GlobalSecondaryIndexes: Match.arrayWith([
        Match.objectLike({
          IndexName: 'GSI1',
        }),
      ]),
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-state-table' },
      ]),
    });
  });

  test('provisions ARM64 provided.al2023 Rust Lambdalith and HTTP API v2 with Name tags', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'provided.al2023',
      Architectures: ['arm64'],
      Handler: 'bootstrap',
      MemorySize: 512,
      Timeout: 30,
      Environment: {
        Variables: Match.objectLike({
          STAGE: 'dev',
          SSM_PREFIX: '/arrenda/dev',
        }),
      },
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-api-lambda' },
      ]),
    });

    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      ProtocolType: 'HTTP',
      Tags: Match.objectLike({
        Name: 'arrenda-stack-http-api',
      }),
    });
  });

  test('provisions CloudFront with OAC, S3 BucketPolicy, /api/* behavior, SPA fallback, Name tags, and CI/CD outputs', () => {
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);

    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 's3:GetObject',
            Effect: 'Allow',
            Principal: {
              Service: 'cloudfront.amazonaws.com',
            },
          }),
        ]),
      },
    });

    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultRootObject: 'index.html',
        CacheBehaviors: Match.arrayWith([
          Match.objectLike({
            PathPattern: '/api/*',
          }),
        ]),
        CustomErrorResponses: Match.arrayWith([
          Match.objectLike({
            ErrorCode: 403,
            ResponseCode: 200,
            ResponsePagePath: '/index.html',
          }),
          Match.objectLike({
            ErrorCode: 404,
            ResponseCode: 200,
            ResponsePagePath: '/index.html',
          }),
        ]),
      }),
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-cloudfront' },
      ]),
    });

    template.hasOutput('FrontendBucketName', {});
    template.hasOutput('CloudFrontDistributionId', {});
    template.hasOutput('CloudFrontUrl', {});
  });
});

describe('ArrendaStack (single stack — prod privateRds mode)', () => {
  const prodTemplate = synthArrendaStack('prod');

  test('places RDS in private isolated subnets and attaches Lambda to VPC', () => {
    prodTemplate.resourceCountIs('AWS::EC2::NatGateway', 1);

    prodTemplate.hasResourceProperties('AWS::RDS::DBInstance', {
      PubliclyAccessible: false,
      DeletionProtection: true,
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-postgres' },
      ]),
    });

    prodTemplate.hasResourceProperties('AWS::Lambda::Function', {
      VpcConfig: Match.objectLike({
        SecurityGroupIds: Match.anyValue(),
        SubnetIds: Match.anyValue(),
      }),
    });
  });
});
