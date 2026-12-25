locals {
  cloud_config = {
    package_update = true
    packages       = ["caddy", "awscli", "python3", "curl"]
    write_files = [
      {
        path        = "/etc/trpg/Caddyfile"
        permissions = "0644"
        content     = templatefile("${path.module}/Caddyfile.tftpl", { hostname = var.hostname })
      },
      {
        path        = "/usr/local/sbin/trpg-deploy"
        permissions = "0755"
        content     = file("${path.module}/../../scripts/install-release.py")
      },
      {
        path        = "/etc/trpg/target.json"
        permissions = "0644"
        content = jsonencode({
          bucket     = aws_s3_bucket.artifacts.id
          account_id = var.account_id
          region     = var.region
        })
      }
    ]
    runcmd = [
      ["sh", "-ec", "mkdir -p /opt/trpg/releases /opt/trpg/assets && install -m 0644 /etc/trpg/Caddyfile /etc/caddy/Caddyfile && caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && systemctl enable --now caddy && systemctl restart caddy && systemctl is-active caddy"]
    ]
  }
}

resource "aws_instance" "web" {
  ami                         = var.ami_id
  instance_type               = "t4g.micro"
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.web.id]
  iam_instance_profile        = aws_iam_instance_profile.web.name
  associate_public_ip_address = true
  user_data_base64            = base64gzip("#cloud-config\n${yamlencode(local.cloud_config)}")
  user_data_replace_on_change = true

  credit_specification {
    cpu_credits = "standard"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 12
    encrypted             = true
    delete_on_termination = true
  }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = { Name = "trpg-sandbox" }

  depends_on = [
    aws_route_table_association.public,
    aws_iam_role_policy_attachment.ssm,
    aws_iam_role_policy.read_release,
    aws_s3_bucket_policy.artifacts
  ]
}

output "public_ip" {
  value = aws_eip.web.public_ip
}

output "deployment_target" {
  value = {
    account_id  = var.account_id
    region      = var.region
    instance_id = aws_instance.web.id
    bucket      = aws_s3_bucket.artifacts.id
    url         = var.hostname == "" ? "http://127.0.0.1:8080" : "https://${var.hostname}"
  }
}
