data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "rooms" {
  name_prefix          = "${var.name}-"
  assume_role_policy   = data.aws_iam_policy_document.assume.json
  permissions_boundary = "arn:aws:iam::${var.account_id}:policy/${var.name}-machine-boundary" # (bootstrap/)
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.rooms.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "rooms" {
  statement {
    sid       = "Address"
    actions   = ["ec2:AssociateAddress"]
    resources = [aws_eip.rooms.arn, "arn:aws:ec2:${var.region}:${var.account_id}:instance/*", "arn:aws:ec2:${var.region}:${var.account_id}:network-interface/*"]
  }
  statement {
    sid       = "Read"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.store.arn}/*"]
  }
  statement {
    sid       = "List"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.store.arn]
  }
  statement {
    sid       = "Write"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.store.arn}/logs/*", "${aws_s3_bucket.store.arn}/certificate/*"]
  }
  statement {
    sid       = "GiveUp"
    actions   = ["autoscaling:SetInstanceHealth"]
    resources = ["arn:aws:autoscaling:${var.region}:${var.account_id}:autoScalingGroup:*:autoScalingGroupName/${var.name}-*"]
  }
  # (the managed policy for Systems Manager reads every parameter of the account)
  statement {
    sid       = "NoParameters"
    effect    = "Deny"
    actions   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath", "ssm:GetParameterHistory"]
    resources = ["*"]
  }
  statement {
    sid       = "Beat"
    actions   = ["cloudwatch:PutMetricData"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "cloudwatch:namespace"
      values   = [var.name]
    }
  }
}

resource "aws_iam_role_policy" "rooms" {
  role   = aws_iam_role.rooms.id
  policy = data.aws_iam_policy_document.rooms.json
}

resource "aws_iam_instance_profile" "rooms" {
  name_prefix = "${var.name}-"
  role        = aws_iam_role.rooms.name
}

resource "aws_launch_template" "rooms" {
  name_prefix            = "${var.name}-"
  image_id               = "resolve:ssm:/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64" # (looked up by each new machine: a new image is no change here)
  instance_type          = var.instance_type
  update_default_version = true
  user_data = base64encode(templatefile("${path.module}/boot.sh", {
    region = var.region, bucket = aws_s3_bucket.store.id, address = aws_eip.rooms.allocation_id, host = var.host, namespace = var.name
    caddy  = var.caddy_version, caddy_sha512 = var.caddy_sha512, origins = join(",", var.origins), rooms = var.rooms, open = var.open ? "1" : "", issuer = "https://${aws_cognito_user_pool.members.endpoint}", client = aws_cognito_user_pool_client.game.id
  }))
  iam_instance_profile { arn = aws_iam_instance_profile.rooms.arn }
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  network_interfaces {
    associate_public_ip_address = true # until it has taken the fixed one over
    security_groups             = [aws_security_group.rooms.id]
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_type           = "gp3"
      volume_size           = var.disk_gb
      encrypted             = true
      delete_on_termination = true
    }
  }
  dynamic "tag_specifications" {
    for_each = ["instance", "volume"]
    content {
      resource_type = tag_specifications.value
      tags          = { Name = var.name, project = var.name }
    }
  }
}

# One machine, and never two: the rooms are in its memory. A broken one is replaced, its rooms end.
resource "aws_autoscaling_group" "rooms" {
  name_prefix               = "${var.name}-"
  min_size                  = var.running ? 1 : 0
  max_size                  = var.running ? 1 : 0
  vpc_zone_identifier       = [aws_subnet.rooms.id]
  health_check_type         = "EC2"
  health_check_grace_period = 300
  # (the first type there is room for; the second is the same with more memory)
  mixed_instances_policy {
    instances_distribution {
      on_demand_allocation_strategy            = "prioritized"
      on_demand_percentage_above_base_capacity = 100
    }
    launch_template {
      launch_template_specification {
        launch_template_id = aws_launch_template.rooms.id
        version            = aws_launch_template.rooms.latest_version
      }
      dynamic "override" {
        for_each = distinct([var.instance_type, var.instance_type_else])
        content { instance_type = override.value }
      }
    }
  }
  instance_maintenance_policy {
    min_healthy_percentage = 0
    max_healthy_percentage = 100
  }
  # A changed setting makes a new machine at once: with the old one left running, `open` would stay open.
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 0
      max_healthy_percentage = 100
    }
  }
  depends_on = [aws_route_table_association.rooms, aws_iam_role_policy.rooms, aws_iam_role_policy_attachment.ssm]
}
