# Once for each account (docs/arch/online-server.md, "Setting it up"): where the state is kept, and the most the machine's role may ever do.
# Its own state stays on the computer that ran it, outside the checkout (init -backend-config=path=…); there is nothing secret in it.
terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "local" {}
}
variable "account_id" { type = string }
variable "region" {
  type    = string
  default = "eu-central-1"
}
variable "name" {
  type    = string
  default = "irtifa-online"
}
provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]
  default_tags { tags = { project = var.name, managed-by = "terraform" } }
}

locals {
  bucket = "arn:aws:s3:::${var.name}-*"
  state  = "arn:aws:s3:::${var.name}-state-${var.account_id}"
}

resource "aws_s3_bucket" "state" {
  bucket = "${var.name}-state-${var.account_id}"
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# The most the machine's role may ever do, whatever is written into it.
data "aws_iam_policy_document" "machine" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:ListBucket"]
    resources = [local.bucket, "${local.bucket}/*"]
  }
  statement {
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [local.state, "${local.state}/*"]
  }
  statement {
    actions   = ["ec2:AssociateAddress", "autoscaling:SetInstanceHealth", "cloudwatch:PutMetricData", "ssm:UpdateInstanceInformation", "ssm:ListAssociations", "ssm:ListInstanceAssociations", "ssm:UpdateInstanceAssociationStatus", "ssm:UpdateAssociationStatus", "ssm:GetDocument", "ssm:DescribeDocument", "ssm:DescribeAssociation", "ssm:GetManifest", "ssm:PutInventory", "ssm:PutComplianceItems", "ssm:PutConfigurePackageResult", "ssm:GetDeployablePatchSnapshotForInstance", "ssmmessages:*", "ec2messages:*"]
    resources = ["*"]
  }
}
resource "aws_iam_policy" "machine" {
  name   = "${var.name}-machine-boundary"
  policy = data.aws_iam_policy_document.machine.json
}

output "state_bucket" { value = aws_s3_bucket.state.id }
output "boundary" { value = aws_iam_policy.machine.arn }
