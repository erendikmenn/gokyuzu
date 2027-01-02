resource "aws_sns_topic" "warn" {
  name = "${var.name}-warnings"
}

resource "aws_sns_topic_subscription" "mail" {
  topic_arn = aws_sns_topic.warn.arn
  protocol  = "email"
  endpoint  = var.mail
}

# The machine says once a minute that its rooms answer at their name, with a certificate that is not about to end and room on the disk
# (boot.sh): five minutes without that is a warning.
resource "aws_cloudwatch_metric_alarm" "silent" {
  count               = var.running ? 1 : 0
  alarm_name          = "${var.name}-silent"
  alarm_description   = "For five minutes the room server has not answered, or its certificate ends within a week, or its disk is 90 % full."
  namespace           = var.name
  metric_name         = "Answers"
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 5
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
  ok_actions          = [aws_sns_topic.warn.arn]
}

# (boot.sh says so; nothing is said while all is well)
resource "aws_cloudwatch_metric_alarm" "trouble" {
  alarm_name          = "${var.name}-trouble"
  alarm_description   = "The room server ended by itself and was started again, so every room was lost, or the measurements could not be put into the bucket, or a new machine could not read those it took back (today's and yesterday's are in the bucket under logs/journal/unread-...), or the day's measurements are full and nothing more is written until midnight (UTC), or the codes' small table did not answer (the logs of the functions ${var.name}-few and ${var.name}-count). journalctl -u online -u online-minute on the machine says which."
  namespace           = var.name
  metric_name         = "Trouble"
  statistic           = "Sum"
  period              = 1200 # (what is not kept is said every quarter of an hour: one mail while it lasts)
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# Mail that comes back: at 5 % Amazon looks at the account, at 10 % it may stop its mail. The rate is the whole account's.
resource "aws_cloudwatch_metric_alarm" "bounces" {
  alarm_name          = "${var.name}-bounces"
  alarm_description   = "More than 2 % of the account's mail comes back."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.BounceRate"
  statistic           = "Maximum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.02
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "ignore"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
# Signing up is closed by now if it was the codes (mail.tf). What may go on is a member who lets their own addresses bounce.
resource "aws_cloudwatch_metric_alarm" "bounces_many" {
  alarm_name          = "${var.name}-bounces-many"
  alarm_description   = "More than 4 % of the account's mail comes back, at 5 % Amazon looks at it. If it is the codes, stop all of them by hand: tools/online/signups.mjs close all. See docs/arch/online-server.md, Codes that come back."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.BounceRate"
  statistic           = "Maximum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.04
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "ignore"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
resource "aws_cloudwatch_metric_alarm" "complaints" {
  alarm_name          = "${var.name}-complaints"
  alarm_description   = "More than 0.1 % of the account's mail is reported as spam."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.ComplaintRate"
  statistic           = "Maximum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.001
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "ignore"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# Spam reports after signing up was closed are about members' own sign-in codes: nothing stops those by itself. At 0.5 % Amazon may stop the mail.
resource "aws_cloudwatch_metric_alarm" "complaints_many" {
  alarm_name          = "${var.name}-complaints-many"
  alarm_description   = "More than 0.3 % of the account's mail is reported as spam, at 0.5 % Amazon may stop it. If it is the codes, stop all of them by hand: tools/online/signups.mjs close all. See docs/arch/online-server.md, Codes that come back."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.ComplaintRate"
  statistic           = "Maximum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.003
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "ignore"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
# Somebody who has codes sent to addresses that exist: nothing comes back, and the account's mails of the day (50,000) are used up for every
# project in it. The first one looks at all of the account's mail and only warns; the others count the game's own (count.mjs), so another
# project's mail closes nothing here: first signing up, far later every code (stop.mjs knows by the name which).
locals {
  sends = {
    sends             = { of = "AWS/SES", metric = "Send", most = 5000, stop = false, says = "The account sent more than 5,000 mails in a day. If it is the codes: tools/online/signups.mjs close, and if they go on, close all." }
    codes-flood-mails = { of = var.name, metric = "Sent", most = 10000, stop = true, says = "The game sent more than 10,000 codes in a day: nobody can sign up or change their name or address. Members still get their sign-in codes." }
    codes-all-sends   = { of = var.name, metric = "Sent", most = 25000, stop = true, says = "The game sent more than 25,000 codes in a day: no code is sent any more, so members cannot sign in (whoever is signed in stays so)." }
  }
}
resource "aws_cloudwatch_metric_alarm" "sends" {
  for_each            = local.sends
  alarm_name          = "${var.name}-${each.key}"
  alarm_description   = "${each.value.says} See docs/arch/online-server.md, Who may sign up."
  namespace           = each.value.of
  metric_name         = each.value.metric
  statistic           = "Sum"
  period              = 86400
  evaluation_periods  = 1
  threshold           = each.value.most
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = concat(each.value.stop ? [aws_lambda_function.mail["stop"].arn] : [], [aws_sns_topic.warn.arn])
}

# The budget below sees nothing until the tag is counted. It can be switched on only when the billing side has heard of it, up to a day
# after the first apply of an account.
resource "aws_ce_cost_allocation_tag" "project" {
  count   = var.cost_tag ? 1 : 0
  tag_key = "project"
  status  = "Active"
}

# (what always runs is about 95 of the 100: a warning below that would come every month)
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
    for_each = [["ACTUAL", 100], ["ACTUAL", 150], ["ACTUAL", 200], ["ACTUAL", 300], ["FORECASTED", 120]]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value[1]
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value[0]
      subscriber_email_addresses = [var.mail]
    }
  }
}
