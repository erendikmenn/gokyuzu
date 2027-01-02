# Members: an e-mail address and a code sent to it, no password. So an address book of addresses and names is all there is to move to
# another account (docs/arch/online-server.md).
resource "aws_sesv2_email_identity" "mail" {
  email_identity = var.mail_domain
}

resource "aws_sesv2_email_identity_mail_from_attributes" "mail" {
  email_identity         = aws_sesv2_email_identity.mail.email_identity
  mail_from_domain       = "bounce.${var.mail_domain}"
  behavior_on_mx_failure = "USE_DEFAULT_VALUE"
}

# (or Amazon mails every address whose code came back to the sender's address: mail.tf counts them, without the address)
resource "aws_sesv2_email_identity_feedback_attributes" "mail" {
  email_identity           = aws_sesv2_email_identity.mail.email_identity
  email_forwarding_enabled = false
  depends_on               = [aws_sesv2_configuration_set_event_destination.codes]
}

resource "aws_cognito_user_pool" "members" {
  name                     = var.name
  user_pool_tier           = "ESSENTIALS"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OPTIONAL" # (nobody has it on; only this way the sign-in code's mail can have our own text)
  deletion_protection      = "ACTIVE"
  username_configuration { case_sensitive = false }
  sign_in_policy { allowed_first_auth_factors = ["PASSWORD", "EMAIL_OTP"] } # (PASSWORD cannot be left out; nobody has one)
  email_configuration {
    email_sending_account = "DEVELOPER"
    configuration_set     = aws_sesv2_configuration_set.codes.configuration_set_name # (mail.tf)
    source_arn            = aws_sesv2_email_identity.mail.arn
    from_email_address    = "=?UTF-8?Q?=C4=B0rtifa?= <${var.mail_from}@${var.mail_domain}>"
  }
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "İrtifa kodun / your code"
    email_message        = "İrtifa'ya kayıt kodun: {####}<br>Bunu sen istemediysen bu e-postayı sil.<br><br>Your İrtifa sign-up code: {####}<br>If you did not ask for it, ignore this mail."
  }
  email_mfa_configuration {
    subject = "İrtifa giriş kodun / your sign-in code" # (count.mjs knows by "sign-in" that it went to an address somebody proved)
    message = "İrtifa'ya giriş kodun: {####}<br>15 dakika geçerli. Bunu sen istemediysen bu e-postayı sil.<br><br>Your İrtifa sign-in code: {####}<br>It works for 15 minutes. If you did not ask for it, ignore this mail."
  }
  account_recovery_setting { # (there is no password to forget)
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }
  lambda_config { # (few.tf, signup.tf)
    pre_authentication  = aws_lambda_function.few.arn
    post_confirmation   = aws_lambda_function.proved.arn
    post_authentication = aws_lambda_function.proved.arn
  }
  user_attribute_update_settings { attributes_require_verification_before_update = ["email"] }
  schema {
    name                = "nickname"
    attribute_data_type = "String"
    required            = true
    mutable             = true
    string_attribute_constraints {
      min_length = 1
      max_length = 16
    }
  }
  lifecycle { prevent_destroy = true }
  depends_on = [aws_lambda_permission.few] # (or every sign-in fails until it may be called)
}

resource "aws_cognito_user_pool_client" "game" {
  name                          = "game"
  user_pool_id                  = aws_cognito_user_pool.members.id
  generate_secret               = false
  explicit_auth_flows           = ["ALLOW_USER_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "LEGACY" # (signing up says that an address is taken anyway; this way a wrong address is told, not waited for)
  enable_token_revocation       = true
  id_token_validity             = 60
  access_token_validity         = 60
  refresh_token_validity        = 90
  auth_session_validity         = 15
  read_attributes               = ["nickname"]
  write_attributes              = ["email", "nickname"]
  token_validity_units {
    id_token      = "minutes"
    access_token  = "minutes"
    refresh_token = "days"
  }
}

output "mail_records" {
  description = "For the domain's DNS: three DKIM CNAMEs, the MX and TXT of the bounce address, and the DMARC policy."
  value = concat(
    [for t in aws_sesv2_email_identity.mail.dkim_signing_attributes[0].tokens : "CNAME ${t}._domainkey.${var.mail_domain} ${t}.dkim.amazonses.com"],
    ["MX bounce.${var.mail_domain} 10 feedback-smtp.${var.region}.amazonses.com", "TXT bounce.${var.mail_domain} v=spf1 include:amazonses.com ~all", "TXT _dmarc.${var.mail_domain} v=DMARC1; p=none"],
  )
}
