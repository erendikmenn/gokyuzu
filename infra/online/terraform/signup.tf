# Signing up is open to everybody, and every address counts as a member of the month, past 10,000 at 0.015 $ each: a rule on how many
# may come, by address and in all (docs/arch/online-server.md, Cost).
resource "aws_wafv2_web_acl" "members" {
  name        = "${var.name}-members"
  description = "How often the members pool is asked."
  scope       = "REGIONAL"
  default_action {
    allow {}
  }
  # Nothing, until too many codes came back (mail.tf). Before the limits: what it turns away uses up nobody's share, and the page is told
  # that signing up is closed, not that it asked too often.
  rule {
    name     = "stopped"
    priority = 0
    action {
      block {
        custom_response {
          response_code            = 429
          custom_response_body_key = "stopped"
          response_header {
            name  = "Access-Control-Allow-Origin"
            value = "*"
          }
        }
      }
    }
    statement {
      regex_pattern_set_reference_statement {
        arn = aws_wafv2_regex_pattern_set.stopped.arn
        field_to_match {
          single_header { name = "x-amz-target" }
        }
        text_transformation {
          priority = 0
          type     = "LOWERCASE"
        }
      }
    }
    visibility_config {
      metric_name                = "${var.name}-stopped"
      cloudwatch_metrics_enabled = true
      sampled_requests_enabled   = false
    }
  }
  # Only what the page asks for (src/online/member.js). Not for other methods: a browser asks first whether it may (OPTIONS), and the
  # room server fetches the pool's keys.
  rule {
    name     = "others"
    priority = 1
    action {
      block {}
    }
    statement {
      and_statement {
        statement {
          byte_match_statement {
            search_string         = "POST"
            positional_constraint = "EXACTLY"
            field_to_match {
              method {}
            }
            text_transformation {
              priority = 0
              type     = "NONE"
            }
          }
        }
        statement {
          not_statement {
            statement {
              regex_match_statement {
                regex_string = "^awscognitoidentityproviderservice\\.(signup|resendconfirmationcode|confirmsignup|initiateauth|respondtoauthchallenge|updateuserattributes|revoketoken|deleteuser)$"
                field_to_match {
                  single_header { name = "x-amz-target" }
                }
                text_transformation {
                  priority = 0
                  type     = "LOWERCASE"
                }
              }
            }
          }
        }
      }
    }
    visibility_config {
      metric_name                = "${var.name}-others"
      cloudwatch_metrics_enabled = true
      sampled_requests_enabled   = false
    }
  }
  dynamic "rule" {
    for_each = { for i, r in local.asks : r.name => merge(r, { place = i + 2 }) }
    content {
      name     = rule.key
      priority = rule.value.place
      action {
        block {
          custom_response {
            response_code            = 429
            custom_response_body_key = "slow"
            response_header {
              name  = "Access-Control-Allow-Origin" # (or the page is told nothing but that there is no line)
              value = "*"
            }
          }
        }
      }
      statement {
        rate_based_statement {
          limit                 = rule.value.limit
          evaluation_window_sec = 600
          aggregate_key_type    = rule.value.by
          scope_down_statement { # (not the browser's own question before each call, OPTIONS: it has no such header)
            regex_match_statement {
              regex_string = "^awscognitoidentityproviderservice\\.(${rule.value.what})$"
              field_to_match {
                single_header { name = "x-amz-target" }
              }
              text_transformation {
                priority = 0
                type     = "LOWERCASE"
              }
            }
          }
        }
      }
      visibility_config {
        metric_name                = "${var.name}-${rule.key}"
        cloudwatch_metrics_enabled = true
        sampled_requests_enabled   = false # (the samples hold addresses)
      }
    }
  }
  custom_response_body { # (the pool passes on the message alone, under a name of its own)
    key          = "stopped"
    content_type = "APPLICATION_JSON"
    content      = jsonencode({ __type = "SignUpsStoppedException", message = "stopped" })
  }
  custom_response_body {
    key          = "slow"
    content_type = "APPLICATION_JSON"
    content      = jsonencode({ __type = "TooManyRequestsException", message = "slow" })
  }
  visibility_config {
    metric_name                = "${var.name}-members"
    cloudwatch_metrics_enabled = true
    sampled_requests_enabled   = false
  }
}

# In ten minutes. A school or a mobile network is one address: some thirty new members from it, and a hundred signing in (two calls each).
# The last rule is for all the page's other calls: Amazon allows so many a second for all the account's pools together, and what WAF turns
# away does not count there.
# The first three calls send a mail to any address somebody types (the third when a member changes theirs), so they share one limit: a
# mail that comes back counts against the whole account (mail.tf).
locals {
  asks = [
    { name = "mail", by = "IP", what = local.mails, limit = 30 },
    { name = "mail-all", by = "CONSTANT", what = local.mails, limit = var.signups },
    { name = "sign-in", by = "IP", what = "initiateauth|respondtoauthchallenge|confirmsignup|revoketoken|deleteuser", limit = 200 },
  ]
}

resource "aws_wafv2_web_acl_association" "members" {
  resource_arn = aws_cognito_user_pool.members.arn
  web_acl_arn  = aws_wafv2_web_acl.members.arn
}

# Signing up is closed for everybody while this one is over its limit, also when a few addresses do it on purpose.
resource "aws_cloudwatch_metric_alarm" "crowded" {
  alarm_name          = "${var.name}-crowded"
  alarm_description   = "Sign-ups were turned away because there were too many from everywhere together (signups). See docs/arch/online-server.md, Who may sign up."
  namespace           = "AWS/WAFV2"
  metric_name         = "BlockedRequests"
  dimensions          = { WebACL = aws_wafv2_web_acl.members.name, Region = var.region, Rule = "${var.name}-mail-all" }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# More new members in a day than the game has had so far: somebody makes them up, or it is time to raise `signups` and this.
resource "aws_cloudwatch_metric_alarm" "signups" {
  alarm_name          = "${var.name}-signups"
  alarm_description   = "More than 1,000 sign-ups in a day."
  namespace           = "AWS/Cognito"
  metric_name         = "SignUpSuccesses"
  dimensions          = { UserPool = aws_cognito_user_pool.members.id, UserPoolClient = aws_cognito_user_pool_client.game.id }
  statistic           = "Sum"
  period              = 86400
  evaluation_periods  = 1
  threshold           = 1000
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}

# Signing up takes a password if somebody sends one: for a stranger's address it would stay theirs after that stranger has proved the
# address. So whoever proves one, with the sign-up's code or a sign-in's, gets a password nobody knows, and the sessions from before end.
data "archive_file" "proved" {
  type        = "zip"
  source_file = "${path.module}/proved.mjs"
  output_path = "${path.root}/.terraform/proved.zip"
}

data "aws_iam_policy_document" "proved_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "proved" {
  name_prefix        = "${var.name}-proved-"
  assume_role_policy = data.aws_iam_policy_document.proved_assume.json
}

data "aws_iam_policy_document" "proved" {
  statement {
    actions   = ["cognito-idp:AdminSetUserPassword", "cognito-idp:AdminUserGlobalSignOut"]
    resources = [aws_cognito_user_pool.members.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.proved.arn}:*"]
  }
}

resource "aws_iam_role_policy" "proved" {
  role   = aws_iam_role.proved.id
  policy = data.aws_iam_policy_document.proved.json
}

resource "aws_cloudwatch_log_group" "proved" {
  name              = "/aws/lambda/${var.name}-proved"
  retention_in_days = var.log_days
}

resource "aws_lambda_function" "proved" {
  function_name    = "${var.name}-proved"
  role             = aws_iam_role.proved.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "proved.handler"
  filename         = data.archive_file.proved.output_path
  source_code_hash = data.archive_file.proved.output_base64sha256
  timeout          = 5 # (the pool waits no longer)
  memory_size      = 512
  depends_on       = [aws_cloudwatch_log_group.proved]
}

resource "aws_lambda_permission" "proved" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.proved.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.members.arn
}

resource "aws_cloudwatch_metric_alarm" "proved" {
  for_each            = toset(["Errors", "Throttles"])
  alarm_name          = "${var.name}-proved-${lower(each.key)}"
  alarm_description   = "Somebody proved their address and no new password was set: signing in fails, or a stranger's password stayed. The function's log names the member; see docs/arch/online-server.md."
  namespace           = "AWS/Lambda"
  metric_name         = each.key
  dimensions          = { FunctionName = aws_lambda_function.proved.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.warn.arn]
}
