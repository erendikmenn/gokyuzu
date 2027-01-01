# Once for each account, by its owner (docs/arch/online-server.md, "Setting it up"): where the state is kept, and the user who does everything
# after this. That user can make and change what belongs to this project and nothing else in the account. Its own state stays on the
# computer that ran it; there is nothing secret in it.
terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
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
variable "mail_domain" { type = string }
provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]
  default_tags { tags = { project = var.name, managed-by = "terraform" } }
}

locals {
  here   = "${var.region}:${var.account_id}"
  bucket = "arn:aws:s3:::${var.name}-*"
  state  = "arn:aws:s3:::${var.name}-state-${var.account_id}"
  limit  = "arn:aws:iam::${var.account_id}:policy/${var.name}-machine-boundary"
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

data "aws_iam_policy_document" "deploy" {
  statement {
    sid       = "Look"
    actions   = ["ec2:Describe*", "autoscaling:Describe*", "cloudwatch:DescribeAlarms", "cloudwatch:ListTagsForResource", "cloudwatch:GetMetricData", "cloudwatch:ListMetrics", "ssm:DescribeInstanceInformation", "ssm:GetCommandInvocation", "ssm:ListCommandInvocations", "cognito-idp:DescribeUserPoolDomain", "ses:GetAccount", "servicequotas:GetServiceQuota", "sts:GetCallerIdentity", "s3:GetBucketLocation"]
    resources = ["*"]
  }
  statement {
    sid       = "Make"
    actions   = ["ec2:CreateVpc", "ec2:CreateSubnet", "ec2:CreateInternetGateway", "ec2:CreateRouteTable", "ec2:CreateSecurityGroup", "ec2:CreateLaunchTemplate", "ec2:AllocateAddress", "ec2:RunInstances", "ec2:ModifyAvailabilityZoneGroup"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:RequestedRegion"
      values   = [var.region]
    }
  }
  statement {
    sid       = "TagWhatIsMade"
    actions   = ["ec2:CreateTags"]
    resources = ["arn:aws:ec2:${local.here}:*/*"]
    condition {
      test     = "StringLike"
      variable = "ec2:CreateAction"
      values   = ["Create*", "AllocateAddress", "RunInstances", "AuthorizeSecurityGroup*"]
    }
  }
  # (what is already there is only touched when it carries this project's tag)
  statement {
    sid       = "ChangeOwn"
    actions   = ["ec2:Delete*", "ec2:Modify*", "ec2:AttachInternetGateway", "ec2:DetachInternetGateway", "ec2:AssociateRouteTable", "ec2:DisassociateRouteTable", "ec2:ReplaceRoute", "ec2:CreateRoute", "ec2:AuthorizeSecurityGroup*", "ec2:RevokeSecurityGroup*", "ec2:CreateLaunchTemplateVersion", "ec2:ReleaseAddress", "ec2:AssociateAddress", "ec2:DisassociateAddress", "ec2:TerminateInstances", "ec2:CreateTags"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/project"
      values   = [var.name]
    }
  }
  statement {
    sid       = "Group"
    actions   = ["autoscaling:*"]
    resources = ["arn:aws:autoscaling:${local.here}:autoScalingGroup:*:autoScalingGroupName/${var.name}-*"]
  }
  statement {
    sid       = "Store"
    actions   = ["s3:*"]
    resources = [local.bucket, "${local.bucket}/*"]
  }
  statement {
    sid       = "Role"
    actions   = ["iam:CreateRole", "iam:PutRolePolicy", "iam:AttachRolePolicy"]
    resources = ["arn:aws:iam::${var.account_id}:role/${var.name}-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [local.limit]
    }
  }
  statement {
    sid       = "RoleRest"
    actions   = ["iam:GetRole", "iam:DeleteRole", "iam:TagRole", "iam:UntagRole", "iam:UpdateAssumeRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:GetRolePolicy", "iam:DeleteRolePolicy", "iam:DetachRolePolicy", "iam:ListInstanceProfilesForRole", "iam:CreateInstanceProfile", "iam:DeleteInstanceProfile", "iam:GetInstanceProfile", "iam:TagInstanceProfile", "iam:AddRoleToInstanceProfile", "iam:RemoveRoleFromInstanceProfile"]
    resources = ["arn:aws:iam::${var.account_id}:role/${var.name}-*", "arn:aws:iam::${var.account_id}:instance-profile/${var.name}-*"]
  }
  statement {
    sid       = "GiveRole"
    actions   = ["iam:PassRole"]
    resources = ["arn:aws:iam::${var.account_id}:role/${var.name}-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ec2.amazonaws.com"]
    }
  }
  statement {
    sid       = "ServiceRoles"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${var.account_id}:role/aws-service-role/*"]
    condition {
      test     = "StringEquals"
      variable = "iam:AWSServiceName"
      values   = ["autoscaling.amazonaws.com", "email.cognito-idp.amazonaws.com"]
    }
  }
  statement {
    sid       = "MembersMake"
    actions   = ["cognito-idp:CreateUserPool"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:RequestTag/project"
      values   = [var.name]
    }
  }
  statement {
    sid       = "Members"
    actions   = ["cognito-idp:*"]
    resources = ["arn:aws:cognito-idp:${local.here}:userpool/*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/project"
      values   = [var.name]
    }
  }
  statement {
    sid       = "Mail"
    actions   = ["ses:*"]
    resources = ["arn:aws:ses:${local.here}:identity/${var.mail_domain}"]
  }
  statement {
    sid       = "Warn"
    actions   = ["sns:*", "cloudwatch:PutMetricAlarm", "cloudwatch:DeleteAlarms", "cloudwatch:TagResource", "cloudwatch:UntagResource", "budgets:ViewBudget", "budgets:ModifyBudget", "budgets:ListTagsForResource", "budgets:TagResource", "budgets:UntagResource"]
    resources = ["arn:aws:sns:${local.here}:${var.name}-*", "arn:aws:cloudwatch:${local.here}:alarm:${var.name}-*", "arn:aws:budgets::${var.account_id}:budget/${var.name}"]
  }
  statement {
    sid       = "Image"
    actions   = ["ssm:GetParameter", "ssm:GetParameters"]
    resources = ["arn:aws:ssm:${var.region}::parameter/aws/service/ami-amazon-linux-latest/*"]
  }
  statement {
    sid       = "Command"
    actions   = ["ssm:SendCommand"]
    resources = ["arn:aws:ssm:${var.region}::document/AWS-RunShellScript"]
  }
  statement {
    sid       = "CommandOwn"
    actions   = ["ssm:SendCommand", "ssm:StartSession"]
    resources = ["arn:aws:ec2:${local.here}:instance/*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/project"
      values   = [var.name]
    }
  }
}
resource "aws_iam_policy" "deploy" {
  name   = "${var.name}-deploy"
  policy = data.aws_iam_policy_document.deploy.json
}

# It gets no key and no password here: its owner gives it a password (and a second factor) in the console, and signs in with `aws login`.
resource "aws_iam_user" "deploy" {
  name = "${var.name}-deploy"
}
resource "aws_iam_user_policy_attachment" "deploy" {
  for_each   = { own = aws_iam_policy.deploy.arn, login = "arn:aws:iam::aws:policy/SignInLocalDevelopmentAccess" }
  user       = aws_iam_user.deploy.name
  policy_arn = each.value
}

output "state_bucket" { value = aws_s3_bucket.state.id }
output "user" { value = aws_iam_user.deploy.name }
output "boundary" { value = aws_iam_policy.machine.arn }
