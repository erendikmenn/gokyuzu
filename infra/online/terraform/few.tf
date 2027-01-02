# So many sign-in codes for each address (few.mjs), and each address that lets them bounce counts once (count.mjs). Both are kept in one small
# table, by a digest of the address: the counts for two days (an address that was freed by hand up to 90, tools/online/free.mjs), those that bounced for a week (Amazon's own list holds these in full anyway);
# and for a day the number of each mail that came back, without whose it was.
# DynamoDB may take a few days more to delete what is over.
resource "aws_dynamodb_table" "codes" {
  name         = "${var.name}-codes"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"
  attribute {
    name = "id"
    type = "S"
  }
  ttl {
    attribute_name = "gone"
    enabled        = true
  }
}

data "archive_file" "few" {
  type        = "zip"
  source_file = "${path.module}/few.mjs"
  output_path = "${path.root}/.terraform/few.zip"
}

resource "aws_iam_role" "few" {
  name_prefix        = "${var.name}-few-"
  assume_role_policy = data.aws_iam_policy_document.proved_assume.json
}

data "aws_iam_policy_document" "few" {
  statement {
    actions   = ["dynamodb:UpdateItem", "dynamodb:GetItem"]
    resources = [aws_dynamodb_table.codes.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.few.arn}:*"]
  }
}

resource "aws_iam_role_policy" "few" {
  role   = aws_iam_role.few.id
  policy = data.aws_iam_policy_document.few.json
}

resource "aws_cloudwatch_log_group" "few" {
  name              = "/aws/lambda/${var.name}-few"
  retention_in_days = var.log_days
}

resource "aws_lambda_function" "few" {
  function_name    = "${var.name}-few"
  role             = aws_iam_role.few.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "few.handler"
  filename         = data.archive_file.few.output_path
  source_code_hash = data.archive_file.few.output_base64sha256
  timeout          = 5 # (the pool waits no longer)
  memory_size      = 512
  environment { variables = { NAME = var.name, TABLE = aws_dynamodb_table.codes.name, HOUR = var.codes.hour, DAY = var.codes.day } }
  depends_on = [aws_cloudwatch_log_group.few, aws_iam_role_policy.few]
}

resource "aws_lambda_permission" "few" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.few.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = "arn:aws:cognito-idp:${var.region}:${var.account_id}:userpool/*" # (not the pool's own: it must be allowed before the pool is told to call it, members.tf)
}

# Turning one away is an error of the function, so a few say nothing; many are somebody who tries.
resource "aws_cloudwatch_metric_alarm" "few" {
  for_each            = { Errors = 30, Throttles = 0 }
  alarm_name          = "${var.name}-few-${lower(each.key)}"
  alarm_description   = "${each.key == "Errors" ? "Many sign-ins were turned away before their code was sent: somebody asks for members' codes again and again." : "The function that counts the sign-in codes was not let run, because too many of the account's functions ran at once: those people could not sign up or in."} See docs/arch/online-server.md, Who may sign up."
  namespace           = "AWS/Lambda"
  metric_name         = each.key
  dimensions          = { FunctionName = aws_lambda_function.few.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.value
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# Somebody had all of a day's codes: a member who cannot sign in before tomorrow, perhaps because a stranger asked for them.
resource "aws_cloudwatch_metric_alarm" "few_day" {
  alarm_name          = "${var.name}-few-day"
  alarm_description   = "An address has had all its sign-in codes of the day (${var.codes.day}, or what free.mjs gave it), and one more was asked for: that member cannot sign in before tomorrow (Türkiye's midnight). Somebody else may have asked for them to keep the member out: tools/online/free.mjs lets the member in again. See docs/arch/online-server.md, Who may sign up."
  namespace           = var.name
  metric_name         = "DayFull"
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# Every one of an hour's sign-ins fails: the function is broken and nobody gets in, or nobody but one who asks too often has tried. Not by
# how often it ran: it runs for a sign-up's mails too, and those go well.
# (`counted` has no point at all then. In a comparison a missing number is 0; FILL leaves the newest hour out when a metric is wholly empty.)
resource "aws_cloudwatch_metric_alarm" "few_all" {
  alarm_name          = "${var.name}-few-all"
  alarm_description   = "Every sign-in of the last hour was turned away before its code was sent: the function that counts them may be broken, then nobody can sign in. Its log says so (/aws/lambda/${var.name}-few). See docs/arch/online-server.md, Who may sign up."
  evaluation_periods  = 1
  threshold           = 2
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
  metric_query {
    id          = "all"
    label       = "Errors, when nothing else came of it"
    expression  = "IF(errors > 1000 * counted, errors, 0)"
    return_data = true
  }
  dynamic "metric_query" {
    for_each = { errors = "Errors", counted = "Counted" }
    content {
      id = metric_query.key
      metric {
        namespace   = metric_query.key == "errors" ? "AWS/Lambda" : var.name
        metric_name = metric_query.value
        dimensions  = metric_query.key == "errors" ? { FunctionName = aws_lambda_function.few.function_name } : {}
        stat        = "Sum"
        period      = 3600
      }
    }
  }
}
