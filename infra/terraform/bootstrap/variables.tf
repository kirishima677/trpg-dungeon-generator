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
