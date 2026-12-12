import { CfnOutput, Duration, Tags } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { StageConfig } from '../config/stage-config';

export interface StorageConstructProps {
  readonly config: StageConfig;
}

/**
 * Private S3 buckets for Arrendatario Express:
 * - `applicant-docs`: Raw applicant uploads with mandatory 30-day automatic
 *   expiration per Ley 21.719 / AGENTS.md privacy invariant.
 * - `fichas`: Generated PDF Ficha del Postulante deliverables.
 */
export class StorageConstruct extends Construct {
  public readonly applicantDocsBucket: s3.Bucket;
  public readonly fichasBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: StorageConstructProps) {
    super(scope, id);

    const { config } = props;
    const autoDelete = !config.isProd;

    const presignedCorsRule: s3.CorsRule = {
      allowedMethods: [
        s3.HttpMethods.PUT,
        s3.HttpMethods.GET,
        s3.HttpMethods.HEAD,
      ],
      allowedOrigins: config.corsAllowedOrigins,
      allowedHeaders: ['*'],
      exposedHeaders: ['ETag'],
      maxAge: 3600,
    };

    this.applicantDocsBucket = new s3.Bucket(this, 'ApplicantDocsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: config.removalPolicy,
      autoDeleteObjects: autoDelete,
      cors: [presignedCorsRule],
      lifecycleRules: [
        {
          id: 'ley-21719-30-day-retention',
          enabled: true,
          expiration: Duration.days(30),
        },
      ],
    });
    Tags.of(this.applicantDocsBucket).add('Name', 'arrenda-stack-applicant-docs', {
      priority: 200,
    });

    this.fichasBucket = new s3.Bucket(this, 'FichasBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: config.removalPolicy,
      autoDeleteObjects: autoDelete,
      cors: [presignedCorsRule],
    });
    Tags.of(this.fichasBucket).add('Name', 'arrenda-stack-fichas', {
      priority: 200,
    });

    new ssm.StringParameter(this, 'DocsBucketParam', {
      parameterName: `${config.ssmPrefix}/storage/docs-bucket`,
      stringValue: this.applicantDocsBucket.bucketName,
      description: 'Private S3 bucket for applicant documents (30-day retention)',
    });

    new ssm.StringParameter(this, 'FichasBucketParam', {
      parameterName: `${config.ssmPrefix}/storage/fichas-bucket`,
      stringValue: this.fichasBucket.bucketName,
      description: 'Private S3 bucket for generated Ficha del Postulante PDFs',
    });

    new CfnOutput(this, 'ApplicantDocsBucketName', {
      value: this.applicantDocsBucket.bucketName,
    });

    new CfnOutput(this, 'FichasBucketName', {
      value: this.fichasBucket.bucketName,
    });
  }
}
