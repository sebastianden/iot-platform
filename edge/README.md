# Certificates and Keys

The [M5Stack Core2 for AWS](m5stack-core2-aws/README.md) uses the certificate built into its secure element, registered with its `register.sh`. It's the only device the backend currently allows to connect.

The other devices need their own certificate, as described below.

## Creating a new certificate

1. Create new certificate in AWS console: AWS IoT &rarr; Security &rarr; Certificates &rarr; Add certificate &rarr; Create certificate
2. Download the private key and rename it to `private.pem.key`
3. Download the certificate and rename it to `certificate.pem.crt`
4. In `backend/lib/iot-stack.ts`, add a thing and a separate policy for the device that only allows its own client ID and its topic `iot/<device>`, then run `make backend`
5. Attach that policy to the certificate: `aws iot attach-policy --policy-name <policy> --target <certificate-arn>`

Use a separate certificate for each device, so one can be revoked without affecting the others.
