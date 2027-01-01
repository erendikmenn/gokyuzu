resource "aws_ec2_availability_zone_group" "local" {
  count         = var.zone_group == "" ? 0 : 1
  group_name    = var.zone_group
  opt_in_status = "opted-in"
}

resource "aws_vpc" "main" {
  cidr_block           = "10.60.0.0/16"
  enable_dns_hostnames = true
  tags                 = { Name = var.name }
}

resource "aws_subnet" "rooms" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.60.1.0/24"
  availability_zone = var.zone
  depends_on        = [aws_ec2_availability_zone_group.local]
  tags              = { Name = "${var.name}-rooms" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = var.name }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
  tags = { Name = var.name }
}

resource "aws_route_table_association" "rooms" {
  subnet_id      = aws_subnet.rooms.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "rooms" {
  name        = "${var.name}-rooms"
  description = "Web only. No SSH: the machine is reached through Systems Manager."
  vpc_id      = aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "web" {
  for_each          = toset(["80", "443"]) # 80: the certificate's check, and a redirect
  security_group_id = aws_security_group.rooms.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = tonumber(each.value)
  to_port           = tonumber(each.value)
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.rooms.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# Kept when the machine is replaced: each new one takes it over as it starts (boot.sh).
resource "aws_eip" "rooms" {
  domain               = "vpc"
  network_border_group = var.zone_group == "" ? var.region : var.zone_group
  depends_on           = [aws_ec2_availability_zone_group.local]
  tags                 = { Name = var.name }
}
