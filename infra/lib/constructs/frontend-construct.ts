import { Duration, Fn, Tags } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53Targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface FrontendConstructProps {
  readonly config: StageConfig;
  readonly httpApi: apigwv2.IHttpApi;
}

/**
 * CloudFront distribution + private `frontend-assets` S3 bucket + Route 53 custom domain:
 * - `S3BucketOrigin.withOriginAccessControl` automatically attaches the scoped
 *   `AWS::S3::BucketPolicy` granting `s3:GetObject` to `cloudfront.amazonaws.com`.
 * - `/api/*` forwards directly to the API Gateway HTTP API v2 origin (caching disabled,
 *   all viewer headers/query/cookies forwarded except Host).
 * - Provisions DNS-validated ACM TLS certificate in `us-east-1`, Route 53 `A`/`AAAA`
 *   Alias records for `<domain>` and `www.<domain>`, and a canonical-host CloudFront
 *   Function redirecting `www.<domain>` and `*.cloudfront.net` SPA visits to `https://<domain>`.
 */
export class FrontendConstruct extends Construct {
  public readonly frontendAssetsBucket: s3.Bucket;
  public readonly distribution: cloudfront.Distribution;
  public readonly certificate?: acm.ICertificate;
  public readonly publicAppUrl: string;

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

    let hostedZone: route53.IHostedZone | undefined;
    let domainNames: string[] | undefined;
    let functionAssociations: cloudfront.FunctionAssociation[] | undefined;

    if (config.domainName && config.hostedZoneId) {
      const apexDomain = config.domainName;
      const wwwDomain = `www.${apexDomain}`;

      hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'HostedZone', {
        hostedZoneId: config.hostedZoneId,
        zoneName: apexDomain,
      });

      const cert = new acm.Certificate(this, 'SiteCertificate', {
        domainName: apexDomain,
        subjectAlternativeNames: [wwwDomain],
        validation: acm.CertificateValidation.fromDns(hostedZone),
      });
      Tags.of(cert).add('Name', 'arrenda-stack-certificate', {
        priority: 200,
      });
      this.certificate = cert;
      domainNames = [apexDomain, wwwDomain];

      const canonicalHostFn = new cloudfront.Function(this, 'CanonicalHostFunction', {
        functionName: `arrenda-${config.stage}-canonical-host`,
        comment: `Redirects www.${apexDomain} and *.cloudfront.net SPA visits to https://${apexDomain}`,
        runtime: cloudfront.FunctionRuntime.JS_2_0,
        code: cloudfront.FunctionCode.fromInline(
          [
            'function handler(event) {',
            '  var request = event.request;',
            '  var host = request.headers.host && request.headers.host.value;',
            `  if (host && host !== '${apexDomain}') {`,
            '    var qsParts = [];',
            '    for (var key in request.querystring) {',
            '      var entry = request.querystring[key];',
            '      if (entry.multiValue) {',
            '        for (var i = 0; i < entry.multiValue.length; i++) {',
            "          qsParts.push(encodeURIComponent(key) + '=' + encodeURIComponent(entry.multiValue[i].value));",
            '        }',
            "      } else if (entry.value !== '') {",
            "        qsParts.push(encodeURIComponent(key) + '=' + encodeURIComponent(entry.value));",
            '      } else {',
            '        qsParts.push(encodeURIComponent(key));',
            '      }',
            '    }',
            "    var qs = qsParts.length > 0 ? '?' + qsParts.join('&') : '';",
            '    return {',
            '      statusCode: 301,',
            "      statusDescription: 'Moved Permanently',",
            '      headers: {',
            `        location: { value: 'https://${apexDomain}' + request.uri + qs }`,
            '      }',
            '    };',
            '  }',
            '  return request;',
            '}',
          ].join('\n'),
        ),
      });

      functionAssociations = [
        {
          function: canonicalHostFn,
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
        },
      ];
    }

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `Umbral / Arrendatario Express (${config.stage}) SPA + /api/* proxy`,
      defaultRootObject: 'index.html',
      ...(domainNames && this.certificate
        ? {
            domainNames,
            certificate: this.certificate,
            minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
          }
        : {}),
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(
          this.frontendAssetsBucket,
        ),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        compress: true,
        ...(functionAssociations ? { functionAssociations } : {}),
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

    if (hostedZone && config.domainName) {
      const cfAliasTarget = route53.RecordTarget.fromAlias(
        new route53Targets.CloudFrontTarget(this.distribution),
      );

      new route53.ARecord(this, 'ApexAliasRecordV4', {
        zone: hostedZone,
        target: cfAliasTarget,
        comment: `Umbral apex IPv4 Alias (${config.domainName})`,
      });
      new route53.AaaaRecord(this, 'ApexAliasRecordV6', {
        zone: hostedZone,
        target: cfAliasTarget,
        comment: `Umbral apex IPv6 Alias (${config.domainName})`,
      });

      new route53.ARecord(this, 'WwwAliasRecordV4', {
        zone: hostedZone,
        recordName: 'www',
        target: cfAliasTarget,
        comment: `Umbral www IPv4 Alias (www.${config.domainName})`,
      });
      new route53.AaaaRecord(this, 'WwwAliasRecordV6', {
        zone: hostedZone,
        recordName: 'www',
        target: cfAliasTarget,
        comment: `Umbral www IPv6 Alias (www.${config.domainName})`,
      });
    }

    this.publicAppUrl = config.domainName
      ? `https://${config.domainName}`
      : `https://${this.distribution.distributionDomainName}`;

    new ssm.StringParameter(this, 'CloudFrontUrlParam', {
      parameterName: `${config.ssmPrefix}/app/cloudfront-url`,
      stringValue: this.publicAppUrl,
      description: 'Public canonical HTTPS URL for Umbral (Arrendatario Express)',
    });
  }
}
