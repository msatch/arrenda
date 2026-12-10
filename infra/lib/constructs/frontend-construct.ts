import { Duration, Fn, Tags } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface FrontendConstructProps {
  readonly config: StageConfig;
  readonly httpApi: apigwv2.IHttpApi;
}

/**
 * CloudFront distribution + private `frontend-assets` S3 bucket:
 * - `S3BucketOrigin.withOriginAccessControl` automatically attaches the scoped
 *   `AWS::S3::BucketPolicy` granting `s3:GetObject` to `cloudfront.amazonaws.com`.
 * - `/api/*` forwards directly to the API Gateway HTTP API v2 origin (caching disabled,
 *   all viewer headers/query/cookies forwarded except Host).
 */
export class FrontendConstruct extends Construct {
  public readonly frontendAssetsBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: FrontendConstructProps) {
    super(scope, id);

    const { config, httpApi } = props;

    this.frontendAssetsBucket = new s3.Bucket(this, 'FrontendAssetsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: config.removalPolicy,
      autoDeleteObjects: !config.isProd,
    });
    Tags.of(this.frontendAssetsBucket).add('Name', 'arrenda-stack-frontend-assets', {
      priority: 200,
    });

    const apiOriginDomain = Fn.parseDomainName(httpApi.apiEndpoint);
    const apiOrigin = new origins.HttpOrigin(apiOriginDomain, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
    });

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `Arrendatario Express (${config.stage}) SPA + /api/* proxy`,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(
          this.frontendAssetsBucket,
        ),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        compress: true,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: apiOrigin,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy:
            cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.minutes(5),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: Duration.minutes(5),
        },
      ],
    });
    Tags.of(this.distribution).add('Name', 'arrenda-stack-cloudfront', {
      priority: 200,
    });

    const cloudfrontUrl = `https://${this.distribution.distributionDomainName}`;

    new ssm.StringParameter(this, 'CloudFrontUrlParam', {
      parameterName: `${config.ssmPrefix}/app/cloudfront-url`,
      stringValue: cloudfrontUrl,
      description: 'Public CloudFront URL for Arrendatario Express',
    });
  }
}
