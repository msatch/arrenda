import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ArrendaStack } from '../lib/arrenda-stack';
import { getStageConfig } from '../lib/config/stage-config';

function synthArrendaStack(privateRds = false): Template {
  const app = new cdk.App();
  const config = getStageConfig({
    regionOverride: 'us-east-1',
    accountOverride: '123456789012',
    privateRds,
  });
  const stackName = `arrenda-stack-${config.stage}`;

  const stack = new ArrendaStack(app, stackName, {
    stackName,
    env: { account: config.account, region: config.region },
    config,
  });

  return Template.fromStack(stack);
}

describe('ArrendaStack (single prod stack — default zero-NAT mode)', () => {
  const template = synthArrendaStack(false);

  test('provisions cost-optimized VPC with 0 NAT Gateways and Name tag', () => {
    template.resourceCountIs('AWS::EC2::VPC', 1);
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.hasResourceProperties('AWS::EC2::VPC', {
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-vpc' },
        { Key: 'Project', Value: 'arrenda' },
        { Key: 'Stage', Value: 'prod' },
      ]),
    });
  });

  test('enforces 30-day lifecycle expiration rule on applicant-docs bucket and CORS on fichas bucket', () => {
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

  test('provisions RDS PostgreSQL 16 db.t4g.micro with rds.force_ssl=1, SSM SecureString password, deletion protection, and Name tag', () => {
    template.resourceCountIs('AWS::SecretsManager::Secret', 0);

    template.hasResourceProperties('AWS::RDS::DBInstance', {
      DBInstanceIdentifier: 'arrenda-prod-pg',
      DBInstanceClass: 'db.t4g.micro',
      Engine: 'postgres',
      EngineVersion: '16',
      StorageType: 'gp3',
      AllocatedStorage: '20',
      MaxAllocatedStorage: 50,
      MultiAZ: false,
      StorageEncrypted: true,
      DeletionProtection: true,
      PubliclyAccessible: true,
      MasterUserPassword: '{{resolve:ssm-secure:/arrenda/prod/db/password}}',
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

  test('provisions DynamoDB single table with PAY_PER_REQUEST, TTL, PITR, GSI1, and Name tag', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'arrenda-prod-state',
      BillingMode: 'PAY_PER_REQUEST',
      PointInTimeRecoverySpecification: {
        PointInTimeRecoveryEnabled: true,
      },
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

  test('provisions ARM64 provided.al2023 Rust Lambdalith, HTTP API v2, and daily EventBridge retention rule', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'arrenda-prod-api',
      Runtime: 'provided.al2023',
      Architectures: ['arm64'],
      Handler: 'bootstrap',
      MemorySize: 512,
      Timeout: 30,
      Environment: {
        Variables: Match.objectLike({
          STAGE: 'prod',
          SSM_PREFIX: '/arrenda/prod',
          CLOUDFRONT_URL: 'https://umbralarriendo.com',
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

    template.hasResourceProperties('AWS::Events::Rule', {
      Name: 'arrenda-prod-retention-schedule',
      ScheduleExpression: 'cron(0 4 * * ? *)',
      State: 'ENABLED',
      Targets: Match.arrayWith([
        Match.objectLike({
          Input: JSON.stringify({
            source: 'arrenda.retention',
            'detail-type': 'DailyRetentionReconcile',
          }),
        }),
      ]),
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
        Aliases: ['umbralarriendo.com', 'www.umbralarriendo.com'],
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

    template.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: 'umbralarriendo.com',
      SubjectAlternativeNames: ['www.umbralarriendo.com'],
      ValidationMethod: 'DNS',
    });

    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'umbralarriendo.com.',
      Type: 'A',
    });

    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'www.umbralarriendo.com.',
      Type: 'A',
    });

    template.hasOutput('FrontendBucketName', {});
    template.hasOutput('CloudFrontDistributionId', {});
    template.hasOutput('CloudFrontUrl', {});
  });
});

describe('ArrendaStack (opt-in privateRds=true mode)', () => {
  const privateTemplate = synthArrendaStack(true);

  test('places RDS in private isolated subnets with NAT Gateway and attaches Lambda to VPC', () => {
    privateTemplate.resourceCountIs('AWS::EC2::NatGateway', 1);

    privateTemplate.hasResourceProperties('AWS::RDS::DBInstance', {
      PubliclyAccessible: false,
      DeletionProtection: true,
      Tags: Match.arrayWith([
        { Key: 'Name', Value: 'arrenda-stack-postgres' },
      ]),
    });

    privateTemplate.hasResourceProperties('AWS::Lambda::Function', {
      VpcConfig: Match.objectLike({
        SecurityGroupIds: Match.anyValue(),
        SubnetIds: Match.anyValue(),
      }),
    });
  });
});
