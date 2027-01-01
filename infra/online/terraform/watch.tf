resource "aws_sns_topic" "warn" {
  name = "${var.name}-warnings"
}

resource "aws_sns_topic_subscription" "mail" {
  topic_arn = aws_sns_topic.warn.arn
  protocol  = "email"
  endpoint  = var.mail
}

# The machine says once a minute that its rooms answer (boot.sh): five minutes without that is a warning.
resource "aws_cloudwatch_metric_alarm" "silent" {
  count               = var.running ? 1 : 0
  alarm_name          = "${var.name}-silent"
  alarm_description   = "The room server has not answered for five minutes."
  namespace           = var.name
  metric_name         = "Answers"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
  ok_actions          = [aws_sns_topic.warn.arn]
}

# Mail that comes back: at 5 % Amazon looks at the account, at 10 % it may stop its mail. The rate is the whole account's.
resource "aws_cloudwatch_metric_alarm" "bounces" {
  alarm_name          = "${var.name}-bounces"
  alarm_description   = "More than 3 % of the account's mail comes back."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.BounceRate"
  statistic           = "Maximum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.03
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

resource "aws_budgets_budget" "month" {
  name         = var.name
  budget_type  = "COST"
  limit_amount = tostring(var.budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  cost_filter {
    name   = "TagKeyValue"
    values = [format("user:project$%s", var.name)]
  }
  dynamic "notification" {
    for_each = { half = 50, most = 90 }
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.mail]
    }
  }
}
