terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# =============================================================================
# Step 1 — Cognito User Pool
# =============================================================================

resource "aws_cognito_user_pool" "main" {
  name = var.project_name

  # Sign-in options: email
  username_attributes = ["email"]

  # Required attributes for sign-up
  schema {
    name                = "email"
    attribute_data_type = "String"
    required            = true
    mutable             = true

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  # Password policy (relaxed for dev)
  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_uppercase = true
    require_numbers   = true
    require_symbols   = false
  }

  # Self-registration enabled
  admin_create_user_config {
    allow_admin_create_user_only = false
  }

  # Account recovery via email
  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # Email provider: Cognito default (free tier, no SES needed)
  email_configuration {
    email_sending_account = "COGNITO_DEFAULT"
  }

  # Auto-verify email
  auto_verified_attributes = ["email"]
}

# =============================================================================
# Step 2 — Cognito Hosted UI Domain
# =============================================================================

resource "aws_cognito_user_pool_domain" "main" {
  domain       = var.cognito_domain_prefix
  user_pool_id = aws_cognito_user_pool.main.id
}

# =============================================================================
# Step 4b — GitLab OIDC Identity Provider
# =============================================================================

resource "aws_cognito_identity_provider" "gitlab" {
  user_pool_id  = aws_cognito_user_pool.main.id
  provider_name = "sgts-gitlab"
  provider_type = "OIDC"

  provider_details = {
    client_id                = var.gitlab_client_id
    client_secret            = var.gitlab_client_secret
    authorize_scopes         = "openid email profile"
    oidc_issuer              = var.gitlab_issuer_url
    attributes_request_method = "GET"
  }

  # Attribute mapping: Cognito attribute = OIDC claim
  attribute_mapping = {
    email    = "email"
    username = "sub"
    name     = "name"
  }
}

# =============================================================================
# Step 3 — App Client (public, no client secret)
# =============================================================================

resource "aws_cognito_user_pool_client" "app" {
  name         = "${var.project_name}-client"
  user_pool_id = aws_cognito_user_pool.main.id

  # Public client — no client secret (SPA runs in browser)
  generate_secret = false

  # Authentication flows
  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]

  # OAuth settings
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes                 = ["openid", "email", "profile"]

  callback_urls = ["${var.app_url}/auth/callback"]
  logout_urls   = ["${var.app_url}/"]

  # Identity providers: both Cognito native and GitLab
  supported_identity_providers = [
    "COGNITO",
    aws_cognito_identity_provider.gitlab.provider_name,
  ]

  # Token expiration
  access_token_validity  = 60  # minutes
  id_token_validity      = 60  # minutes
  refresh_token_validity = 5   # days

  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}

# =============================================================================
# Generate app/.env file from Terraform outputs
# =============================================================================

resource "local_file" "env" {
  filename = "${path.module}/../app/.env"
  content  = <<-EOT
    NUXT_PUBLIC_COGNITO_USER_POOL_ID=${aws_cognito_user_pool.main.id}
    NUXT_PUBLIC_COGNITO_CLIENT_ID=${aws_cognito_user_pool_client.app.id}
    NUXT_PUBLIC_COGNITO_DOMAIN=https://${aws_cognito_user_pool_domain.main.domain}.auth.${var.aws_region}.amazoncognito.com
    NUXT_PUBLIC_COGNITO_REGION=${var.aws_region}
    NUXT_PUBLIC_APP_URL=${var.app_url}
  EOT
}
