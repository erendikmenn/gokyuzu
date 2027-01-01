# The program, the certificate and the measurements outlive the machine.
resource "aws_s3_bucket" "store" {
  bucket_prefix = "${var.name}-"
}

resource "aws_s3_bucket_public_access_block" "store" {
  bucket                  = aws_s3_bucket.store.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "store" {
  bucket = aws_s3_bucket.store.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "store" {
  bucket = aws_s3_bucket.store.id
  rule {
    id     = "logs"
    status = "Enabled"
    filter { prefix = "logs/days/" }
    expiration { days = var.log_days + 1 }
  }
  rule {
    id     = "journal"
    status = "Enabled"
    filter { prefix = "logs/journal/" }
    expiration { days = var.log_days + 1 }
  }
  rule {
    id     = "releases"
    status = "Enabled"
    filter { prefix = "releases/old/" }
    expiration { days = 30 }
  }
}
