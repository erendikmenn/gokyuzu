# So many sign-in codes for each member (few.mjs), and each address that lets them bounce counts once (count.mjs). Both are kept in one small
# table: a count by the member's number, and a digest of the address, which Amazon's own list of such addresses holds in full anyway.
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
    actions   = ["dynamodb:UpdateItem"]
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
  source_arn    = aws_cognito_user_pool.members.arn
}

# Turning one away is an error of the function, so a few say nothing; many are somebody who tries, or a function that fails for everybody.
resource "aws_cloudwatch_metric_alarm" "few" {
  for_each            = { Errors = 30, Throttles = 0 }
  alarm_name          = "${var.name}-few-${lower(each.key)}"
  alarm_description   = "Many sign-ins were turned away before their code was sent: somebody asks for members' codes again and again, or the function that counts them fails and nobody can sign in. Its log says which. See docs/arch/online-server.md, Who may sign up."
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
