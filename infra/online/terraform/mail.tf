# The codes' mails go out under a name of their own, so that they can be stopped by themselves. The account's other mail shares its good
# name: when many come back Amazon stops everything, and somebody who signs up made-up addresses could bring that about. So the codes stop
# first (docs/arch/online-server.md: how to turn them on again).
resource "aws_sesv2_configuration_set" "codes" {
  configuration_set_name = "${var.name}-codes"
  sending_options { sending_enabled = true }
  suppression_options { suppressed_reasons = ["BOUNCE", "COMPLAINT"] }
  lifecycle { ignore_changes = [delivery_options] } # (Amazon fills them in by itself, and every plan would take them out)
}

# Amazon looks at each address first and holds back the mail to one that is not likely to exist; that does not count against the account.
# Terraform's provider has no word for it yet.
locals {
  validation = jsonencode({ ConditionThreshold = { ConditionThresholdEnabled = "ENABLED", OverallConfidenceThreshold = { ConfidenceVerdictThreshold = "MANAGED" } } })
}
resource "terraform_data" "validation" {
  triggers_replace = [aws_sesv2_configuration_set.codes.arn, local.validation, aws_sesv2_configuration_set.codes.suppression_options]
  provisioner "local-exec" {
    command = "aws sesv2 put-configuration-set-suppression-options --region \"$REGION\" --configuration-set-name \"$CODES\" --suppressed-reasons BOUNCE COMPLAINT --validation-options \"$OPTIONS\""
    environment = {
      REGION  = var.region
      CODES   = aws_sesv2_configuration_set.codes.configuration_set_name
      OPTIONS = local.validation
    }
  }
}

# What comes back goes to a function that counts only what Amazon counts (count.mjs).
resource "aws_sns_topic" "codes" {
  name = "${var.name}-codes"
}

data "aws_iam_policy_document" "codes" {
  statement {
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.codes.arn]
    principals {
      type        = "Service"
      identifiers = ["ses.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceAccount"
      values   = [var.account_id]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_sesv2_configuration_set.codes.arn]
    }
  }
}

resource "aws_sns_topic_policy" "codes" {
  arn    = aws_sns_topic.codes.arn
  policy = data.aws_iam_policy_document.codes.json
}

resource "aws_sesv2_configuration_set_event_destination" "codes" {
  configuration_set_name = aws_sesv2_configuration_set.codes.configuration_set_name
  event_destination_name = "counts"
  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT"]
    sns_destination { topic_arn = aws_sns_topic.codes.arn }
  }
  depends_on = [aws_sns_topic_policy.codes]
}

resource "aws_sns_topic_subscription" "count" {
  topic_arn = aws_sns_topic.codes.arn
  protocol  = "lambda"
  endpoint  = aws_lambda_function.mail["count"].arn
}

resource "aws_lambda_permission" "count" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.mail["count"].function_name
  principal     = "sns.amazonaws.com"
  source_arn    = aws_sns_topic.codes.arn
}

resource "aws_cloudwatch_metric_alarm" "codes" {
  for_each = {
    bounces-hour = { metric = "Back", period = 3600, most = var.bounces.hour }
    bounces-day  = { metric = "Back", period = 86400, most = var.bounces.day }
    complaints   = { metric = "Spam", period = 86400, most = 2 }
  }
  alarm_name          = "${var.name}-codes-${each.key}"
  alarm_description   = "Too many codes came back or were called spam: the pool sends no more mail, nobody can sign up or in. See docs/arch/online-server.md."
  namespace           = var.name
  metric_name         = each.value.metric
  statistic           = "Sum"
  period              = each.value.period
  evaluation_periods  = 1
  threshold           = each.value.most
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_lambda_function.mail["stop"].arn, aws_sns_topic.warn.arn]
}

# The two functions: one counts, one stops.
locals {
  mail = {
    count = { NAME = var.name }
    stop  = { CODES = aws_sesv2_configuration_set.codes.configuration_set_name }
  }
}

data "archive_file" "mail" {
  for_each    = local.mail
  type        = "zip"
  source_file = "${path.module}/${each.key}.mjs"
  output_path = "${path.root}/.terraform/${each.key}.zip"
}

resource "aws_iam_role" "mail" {
  for_each           = local.mail
  name_prefix        = "${var.name}-${each.key}-"
  assume_role_policy = data.aws_iam_policy_document.proved_assume.json
}

data "aws_iam_policy_document" "mail" {
  for_each = local.mail
  dynamic "statement" {
    for_each = each.key == "stop" ? [1] : []
    content {
      actions   = ["ses:PutConfigurationSetSendingOptions"]
      resources = [aws_sesv2_configuration_set.codes.arn]
    }
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.mail[each.key].arn}:*"]
  }
}

resource "aws_iam_role_policy" "mail" {
  for_each = local.mail
  role     = aws_iam_role.mail[each.key].id
  policy   = data.aws_iam_policy_document.mail[each.key].json
}

resource "aws_cloudwatch_log_group" "mail" {
  for_each          = local.mail
  name              = "/aws/lambda/${var.name}-${each.key}"
  retention_in_days = var.log_days
}

resource "aws_lambda_function" "mail" {
  for_each         = local.mail
  function_name    = "${var.name}-${each.key}"
  role             = aws_iam_role.mail[each.key].arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "${each.key}.handler"
  filename         = data.archive_file.mail[each.key].output_path
  source_code_hash = data.archive_file.mail[each.key].output_base64sha256
  timeout          = 20
  memory_size      = 256
  environment { variables = each.value }
  depends_on = [aws_cloudwatch_log_group.mail, aws_iam_role_policy.mail]
}

resource "aws_lambda_permission" "stop" {
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.mail["stop"].function_name
  principal      = "lambda.alarms.cloudwatch.amazonaws.com"
  source_account = var.account_id
  source_arn     = "arn:aws:cloudwatch:${var.region}:${var.account_id}:alarm:${var.name}-codes-*"
}

resource "aws_cloudwatch_metric_alarm" "mail" {
  for_each            = local.mail
  alarm_name          = "${var.name}-${each.key}-errors"
  alarm_description   = each.key == "stop" ? "The codes' mail should have stopped and did not: turn it off by hand, docs/arch/online-server.md." : "Codes that came back were not counted: the codes may not stop by themselves."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.mail[each.key].function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
