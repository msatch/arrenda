import { RemovalPolicy } from 'aws-cdk-lib';

export type StageName = 'dev' | 'prod';

export interface StageConfig {
  readonly stage: StageName;
  readonly isProd: boolean;
  readonly region: string;
  readonly account?: string;
  readonly ssmPrefix: string;
  /**
   * Number of NAT Gateways in the VPC.
   * Defaults to 0 in dev/MVP to avoid ~$32/mo per NAT Gateway idle cost.
   */
  readonly natGateways: number;
  /**
   * When false (dev/MVP zero-NAT mode), RDS is placed in PUBLIC subnets with
   * mandatory TLS (`rds.force_ssl = 1`) so the Lambda outside the VPC can reach
   * PostgreSQL at $0 networking cost.
   * When true (prod with `natGateways >= 1`), RDS is placed in PRIVATE_ISOLATED
   * subnets and the Lambda attaches to PRIVATE_WITH_EGRESS subnets.
   */
  readonly privateRds: boolean;
  readonly rdsBackupRetentionDays: number;
  readonly rdsDeletionProtection: boolean;
  readonly dynamoPitr: boolean;
  readonly lambdaMemoryMb: number;
  readonly removalPolicy: RemovalPolicy;
  readonly corsAllowedOrigins: string[];
}

export function getStageConfig(
  rawStage: string | undefined,
  regionOverride?: string,
  accountOverride?: string,
): StageConfig {
  const stage: StageName = rawStage === 'prod' ? 'prod' : 'dev';
  const isProd = stage === 'prod';
  const region = regionOverride ?? process.env.CDK_DEFAULT_REGION ?? 'us-east-1';
  const account = accountOverride ?? process.env.CDK_DEFAULT_ACCOUNT;

  return {
    stage,
    isProd,
    region,
    account,
    ssmPrefix: `/arrenda/${stage}`,
    natGateways: isProd ? 1 : 0,
    privateRds: isProd,
    rdsBackupRetentionDays: isProd ? 7 : 1,
    rdsDeletionProtection: isProd,
    dynamoPitr: isProd,
    lambdaMemoryMb: 512,
    removalPolicy: isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    corsAllowedOrigins: isProd
      ? ['https://app.arrendatarioexpress.cl']
      : ['*'],
  };
}
