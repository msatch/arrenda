<#
.SYNOPSIS
    Seeds ONLY the 5 SecureString secrets under /arrenda/prod/* in AWS SSM Parameter Store.
.DESCRIPTION
    IMPORTANT (CloudFormation ownership):
    The 8 non-secret String parameters (/arrenda/prod/db/{host,port,name,username},
    /arrenda/prod/dynamodb/table-name, /arrenda/prod/storage/{docs-bucket,fichas-bucket},
    and /arrenda/prod/app/cloudfront-url) are created and owned automatically by the
    `arrenda-stack-prod` CDK stack. Pre-creating them causes CloudFormation
    `ParameterAlreadyExists` errors.

    This script ONLY seeds the 5 SecureString secrets required before `cdk deploy`:
      1. /arrenda/prod/db/password
      2. /arrenda/prod/auth/jwt-secret
      3. /arrenda/prod/llm/api-key
      4. /arrenda/prod/billing/webhook-secret
      5. /arrenda/prod/internal/retention-secret

    Values can be supplied via environment variables, entered interactively, or
    auto-generated with -GenerateSecrets. Secret values are NEVER printed.
.EXAMPLE
    .\scripts\bootstrap-ssm.ps1 -Region us-east-1 -GenerateSecrets
.EXAMPLE
    .\scripts\bootstrap-ssm.ps1 -Region us-east-1 -Profile arrenda-prod -DryRun
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$Region = "us-east-1",

    [Parameter(Mandatory = $false)]
    [string]$Profile = "",

    [switch]$GenerateSecrets,

    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$Prefix = "/arrenda/prod"

function New-RdsSafePassword {
    param([int]$Length = 32)
    # RDS-safe alphabet: ASCII letters + digits + -_!# ONLY (no /, ", @, ', \, or spaces)
    $chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!#".ToCharArray()
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    $result = New-Object char[] $Length
    for ($i = 0; $i -lt $Length; $i++) {
        $result[$i] = $chars[$bytes[$i] % $chars.Length]
    }
    return -join $result
}

function New-RandomHex {
    param([int]$HexLength = 48)
    $byteLen = [int][Math]::Ceiling($HexLength / 2)
    $bytes = New-Object byte[] $byteLen
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    }
    finally {
        $rng.Dispose()
    }
    $hex = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
    return $hex.Substring(0, $HexLength)
}

function Get-SecretValue {
    param(
        [string]$EnvVar,
        [string]$PromptText,
        [scriptblock]$Generator = $null,
        [string]$FallbackPlaceholder = ""
    )
    $fromEnv = [Environment]::GetEnvironmentVariable($EnvVar)
    if (-not [string]::IsNullOrWhiteSpace($fromEnv)) {
        return $fromEnv
    }
    if ($GenerateSecrets) {
        if ($null -ne $Generator) {
            return (& $Generator)
        }
        if (-not [string]::IsNullOrWhiteSpace($FallbackPlaceholder)) {
            return $FallbackPlaceholder
        }
    }
    $secure = Read-Host $PromptText -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        $val = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
        if ([string]::IsNullOrWhiteSpace($val) -and -not [string]::IsNullOrWhiteSpace($FallbackPlaceholder)) {
            return $FallbackPlaceholder
        }
        return $val
    }
    finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Put-SsmSecret {
    param(
        [string]$Name,
        [string]$Value
    )
    if ([string]::IsNullOrWhiteSpace($Value)) {
        Write-Warning "Skipping $Name (empty value)."
        return
    }

    if ($DryRun) {
        Write-Host "[DryRun] aws ssm put-parameter --name $Name --type SecureString --value ******** --overwrite --region $Region"
        return
    }

    $args = @(
        "ssm", "put-parameter",
        "--name", $Name,
        "--type", "SecureString",
        "--value", $Value,
        "--overwrite",
        "--region", $Region
    )
    if (-not [string]::IsNullOrWhiteSpace($Profile)) {
        $args += @("--profile", $Profile)
    }

    & aws @args | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to put SSM SecureString parameter: $Name"
    }
    Write-Host "OK: $Name (SecureString)"
}

Write-Host "Bootstrapping 5 SecureString secrets under $Prefix (region: $Region)..."

$dbPassword      = Get-SecretValue -EnvVar "ARRENDA_DB_PASSWORD"            -PromptText "RDS DB password (SecureString)"           -Generator { New-RdsSafePassword -Length 32 }
$jwtSecret       = Get-SecretValue -EnvVar "ARRENDA_JWT_SECRET"             -PromptText "Auth JWT secret (SecureString)"           -Generator { New-RandomHex -HexLength 48 }
$llmApiKey       = Get-SecretValue -EnvVar "ARRENDA_LLM_API_KEY"            -PromptText "LLM API key (SecureString, Enter for placeholder)" -FallbackPlaceholder "CHANGE_ME_LLM_API_KEY"
$webhookSecret   = Get-SecretValue -EnvVar "ARRENDA_BILLING_WEBHOOK_SECRET" -PromptText "Billing webhook HMAC secret (SecureString)" -Generator { New-RandomHex -HexLength 48 }
$retentionSecret = Get-SecretValue -EnvVar "ARRENDA_RETENTION_SECRET"       -PromptText "Internal retention secret (SecureString)" -Generator { New-RandomHex -HexLength 48 }

Put-SsmSecret -Name "$Prefix/db/password"               -Value $dbPassword
Put-SsmSecret -Name "$Prefix/auth/jwt-secret"           -Value $jwtSecret
Put-SsmSecret -Name "$Prefix/llm/api-key"               -Value $llmApiKey
Put-SsmSecret -Name "$Prefix/billing/webhook-secret"    -Value $webhookSecret
Put-SsmSecret -Name "$Prefix/internal/retention-secret" -Value $retentionSecret

Write-Host "Done seeding 5 SecureString secrets under $Prefix."
