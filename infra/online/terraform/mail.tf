# The codes' mails go out under a name of their own, so that they can be counted, and stopped by hand, by themselves. The account's other mail
# shares its good name: when many come back Amazon stops everything, and somebody who signs up made-up addresses could bring that about. So
# signing up stops first (docs/arch/online-server.md: how to open it again).
resource "aws_sesv2_configuration_set" "codes" {
  configuration_set_name = "${var.name}-codes"
  sending_options { sending_enabled = true }
  suppression_options { suppressed_reasons = ["BOUNCE", "COMPLAINT"] }
  lifecycle { ignore_changes = [delivery_options, sending_options] } # (Amazon fills the first in by itself, and every plan would take it out; the second is a switch: no apply turns it)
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
    matching_event_types = ["SEND", "DELIVERY", "REJECT", "BOUNCE", "COMPLAINT"]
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

# Stops when too many came back both as a number and as a share of it and what arrived: Amazon looks at the share, at 5 % of the account's mail,
# and a few among few say nothing. What was only sent is not in that share: mails held back or still under way would hide the others.
# `half` and `lost` only warn. `all-hour` and `all-day` stop every code, the members' too. They count only sign-in codes that came back, which
# went to addresses somebody proved (the pool refuses a sign-in to any other before it sends a code: tried) and then let bounce: made-up addresses close signing up
# and nothing more, however many they are. Each address counts once: Amazon writes to none of them again, but many codes may be under way by
# then and come back late. `all-mails` counts those too, but only while they are of several addresses: one member alone never stops the others.
# few.tf lets one address have so few that it takes eleven of them in a day, or six around midnight, whatever members they are (not one that was freed by hand, tools/online/free.mjs: at most 190 a day).
# `several`: an address counts once in twenty hours (count.mjs), so twice at most in this day, and three are two addresses at least.
# Amazon looks at the account from 5 % on and may stop its mail, the other projects' with it, at 10 %.
locals {
  several = 2
  codes = {
    bounces-hour = { metric = "Back", hours = 1, most = var.bounces.hour, share = 0.05, stop = true }
    bounces-day  = { metric = "Back", hours = 24, most = var.bounces.day, share = 0.04, stop = true }
    complaints   = { metric = "Spam", hours = 24, most = 2, share = 0.001, stop = true }
    all-hour     = { metric = "BackIn", hours = 1, most = var.bounces.all_hour, share = 0.1, stop = true }
    all-day      = { metric = "BackIn", hours = 24, most = var.bounces.all_day, share = 0.1, stop = true }
    all-mails    = { metric = "BackInAll", hours = 24, most = var.bounces.all_mails, share = 0.1, stop = true }
    half         = { metric = "Back", hours = 24, most = floor(var.bounces.day / 2), share = 0.02, stop = false }
    lost         = { metric = "Lost", hours = 1, most = 5, share = 0.1, stop = false }
  }
}
resource "aws_cloudwatch_metric_alarm" "codes" {
  for_each   = local.codes
  alarm_name = "${var.name}-codes-${each.key}"
  alarm_description = (startswith(each.key, "all-") ? "Too many sign-in codes came back from addresses that had been proved: no code is sent any more, so members cannot sign in either (whoever is signed in stays so). See docs/arch/online-server.md, Codes that come back."
    : each.value.stop ? "Too many codes came back or were called spam: nobody can sign up or change their name or address. Members still get their sign-in codes. See docs/arch/online-server.md, Codes that come back."
    : each.key == "half" ? "Half as many codes came back as would close signing up. See docs/arch/online-server.md, Codes that come back."
  : "Codes that never arrived: held back by Amazon, refused or a full mailbox. See docs/arch/online-server.md, No code comes.")
  evaluation_periods  = 1
  threshold           = each.value.most
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = concat(each.value.stop ? [aws_lambda_function.mail["stop"].arn] : [], [aws_sns_topic.warn.arn])
  metric_query {
    id          = "many"
    label       = "${each.value.metric}, when more than ${format("%.3g", each.value.share * 100)} % of what arrived or did not"
    expression  = "IF(FILL(some, 0) > ${each.value.share} * (FILL(arrived, 0) + FILL(some, 0))${each.key == "all-mails" ? " AND FILL(from, 0) > ${local.several}" : ""}, FILL(some, 0), 0)"
    return_data = true
  }
  dynamic "metric_query" {
    for_each = merge({ some = each.value.metric, arrived = "Arrived" }, each.key == "all-mails" ? { from = "BackInFrom" } : {})
    content {
      id = metric_query.key
      metric {
        namespace   = var.name
        metric_name = metric_query.value
        stat        = "Sum"
        period      = each.value.hours * 3600
      }
    }
  }
}

# What is stopped: the calls that send a mail to an address somebody typed (signup.tf has the rule). Not a member's sign-in code, which
# goes to an address that was proved: a stranger who signs up made-up addresses must not lock everybody out. The switch is this set of
# patterns: the function puts `mails` into it, tools/online/signups.mjs takes it out again, and no apply touches it.
locals {
  mails = "signup|resendconfirmationcode|updateuserattributes|getuserattributeverificationcode" # (the page does not ask for the last one)
}
resource "aws_wafv2_regex_pattern_set" "stopped" {
  name        = "${var.name}-stopped"
  description = "The calls that are turned away at present: tools/online/signups.mjs" # (WAF takes no brackets)
  scope       = "REGIONAL"
  regular_expression { regex_string = "^-$" } # (nothing: an empty set is not taken)
  lifecycle { ignore_changes = [regular_expression] }
}

# The two functions: one counts, one stops.
locals {
  mail = {
    count = { NAME = var.name, TABLE = aws_dynamodb_table.codes.name }
    stop  = { SET = aws_wafv2_regex_pattern_set.stopped.id, NAME = aws_wafv2_regex_pattern_set.stopped.name, CALLS = "^awscognitoidentityproviderservice\\.(${local.mails})$", CODES = aws_sesv2_configuration_set.codes.configuration_set_name }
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
      actions   = ["wafv2:GetRegexPatternSet", "wafv2:UpdateRegexPatternSet"]
      resources = [aws_wafv2_regex_pattern_set.stopped.arn]
    }
  }
  dynamic "statement" {
    for_each = each.key == "stop" ? [1] : []
    content {
      actions   = ["ses:PutConfigurationSetSendingOptions"]
      resources = [aws_sesv2_configuration_set.codes.arn]
    }
  }
  dynamic "statement" {
    for_each = each.key == "count" ? [1] : []
    content {
      actions   = ["dynamodb:PutItem"]
      resources = [aws_dynamodb_table.codes.arn]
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
  alarm_description   = each.key == "stop" ? "Signing up should have stopped and did not: close it by hand (tools/online/signups.mjs close, or close all if the alarm was codes-all-...)." : "Codes that came back were not counted: signing up may not stop by itself."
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

# A function that was not let run, and an event that did not reach it, are no error of its own.
resource "aws_cloudwatch_metric_alarm" "uncounted" {
  for_each = merge({ for f in keys(local.mail) : "${f}-throttles" => { namespace = "AWS/Lambda", metric = "Throttles", of = { FunctionName = aws_lambda_function.mail[f].function_name } } },
  { count-failed = { namespace = "AWS/SNS", metric = "NumberOfNotificationsFailed", of = { TopicName = aws_sns_topic.codes.name } } })
  alarm_name          = "${var.name}-${each.key}"
  alarm_description   = "What came back may not be counted, or signing up not stopped: see docs/arch/online-server.md, Codes that come back."
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.of
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
