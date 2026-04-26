variable "aws_region" {
  description = "AWS region for the Cognito User Pool"
  type        = string
  default     = "ap-southeast-1"
}

variable "project_name" {
  description = "Project name used for naming resources"
  type        = string
  default     = "cognito-nuxt-demo"
}

variable "cognito_domain_prefix" {
  description = "Prefix for the Cognito Hosted UI domain (must be globally unique)"
  type        = string
}

variable "app_url" {
  description = "The application URL (used for callback and sign-out URLs)"
  type        = string
  default     = "http://localhost:3000"
}

# GitLab OIDC IdP
variable "gitlab_issuer_url" {
  description = "GitLab OIDC issuer URL"
  type        = string
  default     = "https://sgts.gitlab-dedicated.com"
}

variable "gitlab_client_id" {
  description = "GitLab OAuth Application ID"
  type        = string
  sensitive   = true
}

variable "gitlab_client_secret" {
  description = "GitLab OAuth Application Secret"
  type        = string
  sensitive   = true
}
