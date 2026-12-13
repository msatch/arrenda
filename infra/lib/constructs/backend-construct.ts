import * as fs from 'fs';
import * as path from 'path';
import { CfnOutput, Duration, Stack, Tags } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface BackendConstructProps {
  readonly config: StageConfig;
  readonly stateTable: dynamodb.ITable;
  readonly applicantDocsBucket: s3.IBucket;
  readonly fichasBucket: s3.IBucket;
  readonly vpc?: ec2.IVpc;
  readonly lambdaSecurityGroup?: ec2.ISecurityGroup;
}

function resolveLambdaAssetPath(): string {
  const rustBuildDir = path.resolve(
    __dirname,
    '../../../backend/target/lambda/arrenda-api',
  );
  const rustBootstrap = path.join(rustBuildDir, 'bootstrap');
  if (fs.existsSync(rustBootstrap)) {
    return rustBuildDir;
  }
  return path.resolve(__dirname, '../../placeholder-lambda');
}

export class BackendConstruct extends Construct {
  public readonly apiFunction: lambda.Function;
  public readonly httpApi: apigwv2.HttpApi;
  public readonly retentionScheduleRule: events.Rule;

  constructor(scope: Construct, id: string, props: BackendConstructProps) {
    super(scope, id);

    const {
      config,
      stateTable,
      applicantDocsBucket,
      fichasBucket,
      vpc,
      lambdaSecurityGroup,
    } = props;

    const stack = Stack.of(this);

    const vpcProps: Partial<lambda.FunctionProps> =
      config.privateRds && vpc && lambdaSecurityGroup
        ? {
            vpc,
            vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
            securityGroups: [lambdaSecurityGroup],
          }
        : {};

    this.apiFunction = new lambda.Function(this, 'ApiFunction', {
      functionName: `arrenda-${config.stage}-api`,
      runtime: lambda.Runtime.PROVIDED_AL2023,
      architecture: lambda.Architecture.ARM_64,
      handler: 'bootstrap',
      code: lambda.Code.fromAsset(resolveLambdaAssetPath()),
      memorySize: config.lambdaMemoryMb,
      timeout: Duration.seconds(30),
      ...vpcProps,
      environment: {
        STAGE: config.stage,
        SSM_PREFIX: config.ssmPrefix,
        DYNAMODB_TABLE: stateTable.tableName,
        DOCS_BUCKET: applicantDocsBucket.bucketName,
        FICHAS_BUCKET: fichasBucket.bucketName,
        ...(config.domainName
          ? { CLOUDFRONT_URL: `https://${config.domainName}` }
          : {}),
      },
    });
    Tags.of(this.apiFunction).add('Name', 'arrenda-stack-api-lambda', {
      priority: 200,
    });

    stateTable.grantReadWriteData(this.apiFunction);
    applicantDocsBucket.grantReadWrite(this.apiFunction);
    fichasBucket.grantReadWrite(this.apiFunction);

    this.apiFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          'ssm:GetParameter',
          'ssm:GetParameters',
          'ssm:GetParametersByPath',
        ],
        resources: [
          stack.formatArn({
            service: 'ssm',
            resource: 'parameter',
            resourceName: `${config.ssmPrefix.replace(/^\//, '')}/*`,
          }),
        ],
      }),
    );

    const lambdaIntegration = new HttpLambdaIntegration(
      'RustApiIntegration',
      this.apiFunction,
    );

    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: `arrenda-${config.stage}-http-api`,
      description: `Arrendatario Express HTTP API (${config.stage})`,
      defaultIntegration: lambdaIntegration,
    });
    Tags.of(this.httpApi).add('Name', 'arrenda-stack-http-api', {
      priority: 200,
    });

    this.httpApi.addRoutes({
      path: '/api/{proxy+}',
      methods: [apigwv2.HttpMethod.ANY],
      integration: lambdaIntegration,
    });

    // Daily Ley 21.719 30-day document retention reconciliation (04:00 UTC / 01:00 CLT)
    this.retentionScheduleRule = new events.Rule(this, 'RetentionScheduleRule', {
      ruleName: `arrenda-${config.stage}-retention-schedule`,
      description:
        'Daily 04:00 UTC trigger for Ley 21.719 30-day document retention reconciliation',
      schedule: events.Schedule.cron({ minute: '0', hour: '4' }),
      targets: [
        new targets.LambdaFunction(this.apiFunction, {
          event: events.RuleTargetInput.fromObject({
            source: 'arrenda.retention',
            'detail-type': 'DailyRetentionReconcile',
          }),
        }),
      ],
    });
    Tags.of(this.retentionScheduleRule).add(
      'Name',
      'arrenda-stack-retention-schedule',
      { priority: 200 },
    );

    new CfnOutput(this, 'HttpApiEndpoint', {
      value: this.httpApi.apiEndpoint,
      description: 'API Gateway HTTP API v2 endpoint URL',
    });

    new CfnOutput(this, 'ApiFunctionName', {
      value: this.apiFunction.functionName,
      description: 'Rust Lambdalith function name',
    });
  }
}
