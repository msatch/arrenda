<#
.SYNOPSIS
    Seeds AWS SSM Parameter Store parameters under /arrenda/prod/* without hardcoding secrets.
.DESCRIPTION
    Creates or updates Standard (String) and SecureString parameters required by Arrendatario Express (single prod environment).
    Values can be supplied via environment variables or entered interactively at the prompt.
.EXAMPLE
    .\scripts\bootstrap-ssm.ps1 -Region us-east-1
.EXAMPLE
    .\scripts\bootstrap-ssm.ps1 -Region us-east-1 -Profile arrenda-prod -DryRun
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$Region = "us-east-1",

    [Parameter(Mandatory = $false)]
    [string]$Profile = "",

    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$Prefix = "/arrenda/prod"

function Get-PlainValue {
    param(
        [string]$EnvVar,
        [string]$PromptText,
        [string]$DefaultValue = ""
    )
    $fromEnv = [Environment]::GetEnvironmentVariable($EnvVar)
    if (-not [string]::IsNullOrWhiteSpace($fromEnv)) {
        return $fromEnv
    }
    if ($DefaultValue) {
        $inputVal = Read-Host "$PromptText [$DefaultValue]"
        if ([string]::IsNullOrWhiteSpace($inputVal)) { return $DefaultValue }
        return $inputVal
    }
    return Read-Host $PromptText
}

function Get-SecretValue {
    param(
        [string]$EnvVar,
        [string]$PromptText
    )
    $fromEnv = [Environment]::GetEnvironmentVariable($EnvVar)
    if (-not [string]::IsNullOrWhiteSpace($fromEnv)) {
        return $fromEnv
    }
    $secure = Read-Host $PromptText -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    }
    finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Put-SsmParam {
    param(
        [string]$Name,
        [string]$Value,
        [ValidateSet("String", "SecureString")]
        [string]$Type
    )
    if ([string]::IsNullOrWhiteSpace($Value)) {
        Write-Warning "Skipping $Name (empty value)."
        return
    }

    if ($DryRun) {
        $display = if ($Type -eq "SecureString") { "********" } else { $Value }
        Write-Host "[DryRun] aws ssm put-parameter --name $Name --type $Type --value $display --overwrite --region $Region"
        return
    }

    $args = @(
        "ssm", "put-parameter",
        "--name", $Name,
        "--type", $Type,
        "--value", $Value,
        "--overwrite",
        "--region", $Region
    )
    if (-not [string]::IsNullOrWhiteSpace($Profile)) {
        $args += @("--profile", $Profile)
    }

    & aws @args | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to put SSM parameter: $Name"
    }
    Write-Host "OK: $Name ($Type)"
}

Write-Host "Bootstrapping SSM parameters under $Prefix (region: $Region)..."

# Non-secret configuration (String)
$dbHost       = Get-PlainValue -EnvVar "ARRENDA_DB_HOST"        -PromptText "RDS DB host" -DefaultValue "localhost"
$dbPort       = Get-PlainValue -EnvVar "ARRENDA_DB_PORT"        -PromptText "RDS DB port" -DefaultValue "5432"
$dbName       = Get-PlainValue -EnvVar "ARRENDA_DB_NAME"        -PromptText "RDS DB name" -DefaultValue "arrenda"
$dbUser       = Get-PlainValue -EnvVar "ARRENDA_DB_USERNAME"    -PromptText "RDS DB username" -DefaultValue "arrenda_app"
$docsBucket   = Get-PlainValue -EnvVar "ARRENDA_DOCS_BUCKET"    -PromptText "Applicant docs S3 bucket" -DefaultValue "arrenda-prod-applicant-docs"
$fichasBucket = Get-PlainValue -EnvVar "ARRENDA_FICHAS_BUCKET"  -PromptText "Fichas S3 bucket" -DefaultValue "arrenda-prod-fichas"
$ddbTable     = Get-PlainValue -EnvVar "ARRENDA_DDB_TABLE"      -PromptText "DynamoDB state table name" -DefaultValue "arrenda-prod-state"
$cfUrl        = Get-PlainValue -EnvVar "ARRENDA_CLOUDFRONT_URL" -PromptText "CloudFront URL (https://...)" -DefaultValue "https://localhost:5173"

# Secrets (SecureString)
$dbPassword      = Get-SecretValue -EnvVar "ARRENDA_DB_PASSWORD"        -PromptText "RDS DB password (SecureString)"
$llmApiKey       = Get-SecretValue -EnvVar "ARRENDA_LLM_API_KEY"        -PromptText "LLM API key (SecureString)"
$jwtSecret       = Get-SecretValue -EnvVar "ARRENDA_JWT_SECRET"         -PromptText "Auth JWT secret (SecureString)"
$webhookSecret   = Get-SecretValue -EnvVar "ARRENDA_BILLING_WEBHOOK_SECRET" -PromptText "Billing webhook HMAC secret (SecureString)"
$retentionSecret = Get-SecretValue -EnvVar "ARRENDA_RETENTION_SECRET"   -PromptText "Internal retention secret (SecureString)"

Put-SsmParam -Name "$Prefix/db/host"                    -Value $dbHost          -Type "String"
Put-SsmParam -Name "$Prefix/db/port"                    -Value $dbPort          -Type "String"
Put-SsmParam -Name "$Prefix/db/name"                    -Value $dbName          -Type "String"
Put-SsmParam -Name "$Prefix/db/username"                -Value $dbUser          -Type "String"
Put-SsmParam -Name "$Prefix/db/password"                -Value $dbPassword      -Type "SecureString"
Put-SsmParam -Name "$Prefix/storage/docs-bucket"        -Value $docsBucket      -Type "String"
Put-SsmParam -Name "$Prefix/storage/fichas-bucket"      -Value $fichasBucket    -Type "String"
Put-SsmParam -Name "$Prefix/dynamodb/table-name"        -Value $ddbTable        -Type "String"
Put-SsmParam -Name "$Prefix/app/cloudfront-url"         -Value $cfUrl           -Type "String"
Put-SsmParam -Name "$Prefix/llm/api-key"                -Value $llmApiKey       -Type "SecureString"
Put-SsmParam -Name "$Prefix/auth/jwt-secret"            -Value $jwtSecret       -Type "SecureString"
Put-SsmParam -Name "$Prefix/billing/webhook-secret"     -Value $webhookSecret   -Type "SecureString"
Put-SsmParam -Name "$Prefix/internal/retention-secret"  -Value $retentionSecret -Type "SecureString"

Write-Host "Done seeding SSM parameters under $Prefix."
