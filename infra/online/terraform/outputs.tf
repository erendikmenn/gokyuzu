output "address" {
  description = "Point the host's A record here (DNS only, no proxy)."
  value       = aws_eip.rooms.public_ip
}
output "bucket" { value = aws_s3_bucket.store.id }
output "group" { value = aws_autoscaling_group.rooms.name }
