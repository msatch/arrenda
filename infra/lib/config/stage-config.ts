import { RemovalPolicy } from 'aws-cdk-lib';

export type StageName = 'prod';

export interface StageConfig {
  readonly stage: StageName;
  readonly isProd: boolean;
  readonly region: string;
  readonly account?: string;
  readonly ssmPrefix: string;
  /**
   * Number of NAT Gateways in the VPC.
   * Defaults to 0 even in prod to avoid ~$32/mo idle NAT cost.
   * Pass `-c privateRds=true` to opt into private VPC + 1 NAT Gateway.
   */
  readonly natGateways: number;
  /**
   * When false (default zero-NAT mode), RDS is placed in PUBLIC subnets with
   * mandatory TLS (`rds.force_ssl = 1`) so the Lambda outside the VPC reaches
   * PostgreSQL at $0 networking cost.
   * When true (`-c privateRds=true`), RDS is placed in PRIVATE_ISOLATED subnets
   * and Lambda attaches to PRIVATE_WITH_EGRESS subnets behind a NAT Gateway.
   */
  readonly privateRds: boolean;
  readonly rdsBackupRetentionDays: number;
  readonly rdsDeletionProtection: boolean;
  readonly dynamoPitr: boolean;
  readonly lambdaMemoryMb: number;
  readonly removalPolicy: RemovalPolicy;
  readonly corsAllowedOrigins: string[];
  /**
   * Canonical custom domain registered in Route 53 (`umbralarriendo.com`).
   */
  readonly domainName?: string;
  /**
   * Route 53 Public Hosted Zone ID for `domainName` (avoids online CDK context lookups in CI).
   */
  readonly hostedZoneId?: string;
}

export interface StageConfigOptions {
  readonly regionOverride?: string;
  readonly accountOverride?: string;
  readonly privateRds?: boolean;
  readonly domainName?: string;
  readonly hostedZoneId?: string;
}

export function getStageConfig(options: StageConfigOptions = {}): StageConfig {
  const stage: StageName = 'prod';
  const privateRds = options.privateRds ?? false;
  const region =
    options.regionOverride ?? process.env.CDK_DEFAULT_REGION ?? 'us-east-1';
  const account = options.accountOverride ?? process.env.CDK_DEFAULT_ACCOUNT;
  const domainName = options.domainName ?? 'umbralarriendo.com';
  const hostedZoneId = options.hostedZoneId ?? 'Z05545541JRXOCIKVVLWI';

  return {
    stage,
    isProd: true,
    region,
    account,
    ssmPrefix: `/arrenda/${stage}`,
    natGateways: privateRds ? 1 : 0,
    privateRds,
    rdsBackupRetentionDays: 7,
    rdsDeletionProtection: true,
    dynamoPitr: true,
    lambdaMemoryMb: 512,
    removalPolicy: RemovalPolicy.RETAIN,
    corsAllowedOrigins: ['*'],
    domainName,
    hostedZoneId,
  };
}
