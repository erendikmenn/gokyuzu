# The codes' mails go out under a name of their own, so that they can be stopped by themselves. The account's other mail shares its good
# name: when many come back Amazon stops everything, and somebody who signs up made-up addresses could bring that about. So the codes stop
# first (docs/arch/online-server.md: how to turn them on again).
resource "aws_sesv2_configuration_set" "codes" {
  configuration_set_name = "${var.name}-codes"
  sending_options { sending_enabled = true }
}

resource "aws_sesv2_configuration_set_event_destination" "codes" {
  configuration_set_name = aws_sesv2_configuration_set.codes.configuration_set_name
  event_destination_name = "counts"
  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT"]
    cloud_watch_destination {
      dimension_configuration {
        dimension_name          = "ses:configuration-set"
        dimension_value_source  = "MESSAGE_TAG"
        default_dimension_value = "none"
      }
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "codes" {
  for_each = {
    bounces-hour = { metric = "Bounce", period = 3600, most = var.bounces.hour }
    bounces-day  = { metric = "Bounce", period = 86400, most = var.bounces.day }
    complaints   = { metric = "Complaint", period = 86400, most = 2 }
  }
  alarm_name          = "${var.name}-codes-${each.key}"
  alarm_description   = "Too many codes came back or were called spam: the pool sends no more mail, nobody can sign up or in. See docs/arch/online-server.md."
  namespace           = "AWS/SES"
  metric_name         = each.value.metric
  dimensions          = { "ses:configuration-set" = aws_sesv2_configuration_set.codes.configuration_set_name }
  statistic           = "Sum"
  period              = each.value.period
  evaluation_periods  = 1
  threshold           = each.value.most
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_lambda_function.stop.arn, aws_sns_topic.warn.arn]
}

data "archive_file" "stop" {
  type        = "zip"
  source_file = "${path.module}/stop.mjs"
  output_path = "${path.root}/.terraform/stop.zip"
}

resource "aws_iam_role" "stop" {
  name_prefix        = "${var.name}-stop-"
  assume_role_policy = data.aws_iam_policy_document.proved_assume.json
}

data "aws_iam_policy_document" "stop" {
  statement {
    actions   = ["ses:PutConfigurationSetSendingOptions"]
    resources = [aws_sesv2_configuration_set.codes.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.stop.arn}:*"]
  }
}

resource "aws_iam_role_policy" "stop" {
  role   = aws_iam_role.stop.id
  policy = data.aws_iam_policy_document.stop.json
}

resource "aws_cloudwatch_log_group" "stop" {
  name              = "/aws/lambda/${var.name}-stop"
  retention_in_days = var.log_days
}

resource "aws_lambda_function" "stop" {
  function_name    = "${var.name}-stop"
  role             = aws_iam_role.stop.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "stop.handler"
  filename         = data.archive_file.stop.output_path
  source_code_hash = data.archive_file.stop.output_base64sha256
  timeout          = 20
  memory_size      = 256
  environment {
    variables = { CODES = aws_sesv2_configuration_set.codes.configuration_set_name }
  }
  depends_on = [aws_cloudwatch_log_group.stop, aws_iam_role_policy.stop]
}

resource "aws_lambda_permission" "stop" {
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.stop.function_name
  principal      = "lambda.alarms.cloudwatch.amazonaws.com"
  source_account = var.account_id
  source_arn     = "arn:aws:cloudwatch:${var.region}:${var.account_id}:alarm:${var.name}-codes-*"
}
