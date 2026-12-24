variable "region" {
  type    = string
  default = "ap-northeast-1"
}

variable "account_id" {
  type        = string
  description = "Expected AWS account ID; checked by the provider."

  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Set the expected 12-digit AWS account ID."
  }
}

variable "ami_id" {
  type        = string
  description = "Pinned Canonical Ubuntu 24.04 LTS ARM64 AMI in the chosen region."

  validation {
    condition     = can(regex("^ami-[0-9a-f]{17}$", var.ami_id))
    error_message = "Resolve and pin a current Ubuntu ARM64 AMI ID."
  }
}

variable "hostname" {
  type        = string
  default     = ""
  description = "Empty: SSM-only. Otherwise, a public DNS hostname for HTTPS."

  validation {
    condition     = var.hostname == "" || (length(var.hostname) <= 253 && can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.hostname)))
    error_message = "Use an empty value or a lower-case fully qualified DNS hostname."
  }
}
