# IoT Platform

[![AWS](https://img.shields.io/static/v1?label=built%20on&message=AWS&color=green&logo=amazonaws)](https://aws.amazon.com)
[![Python](https://img.shields.io/static/v1?label=python&message=3.12&color=blue&logo=python&logoColor=white)]()
[![CDK](https://img.shields.io/badge/aws--cdk-2.174.1-green)](https://docs.aws.amazon.com/cdk/api/v2/)
[![Code Size](https://img.shields.io/github/languages/code-size/sebastianden/iot-platform)]()
[![License](https://img.shields.io/github/license/sebastianden/iot-platform)]()

This repository contains everything necessary to spin up a fully functioning IoT platform including configuration of edge devices, fully functional AWS backend and Next.js frontend. All AWS service usage is within the free tier range. Deploying and running this project costs exactly 0$.

<p align="center">
  <img src="img/474shots_so.png" width="45%" />
  <img src="img/225shots_so.png" width="45%" />
</p>

## Architecture

The resources deployed in the AWS cloud will enable storing and retrieval of the IoT sensor data. An IoT rule inserts all data published to a certain MQTT topic into multiple columns of a DynamoDB table. Via a POST request to a REST ApiGateway a lambda function can be triggered to query the database table and return all data from a specified time interval.

![](img/iot-platform-architecture.drawio.png)

## Getting Started

### Sensors

Follow the instructions of the `README.md` in the respective sensor type's directory in the `edge/` folder.

### Deploying Frontend & Backend

Prerequisites:

- Node
- AWS CLI
- AWS CDK

Configuration is kept out of the repository. The AWS account and region are taken from your active AWS credentials/profile. Copy `.env.example` to `.env` and fill in the IoT certificate ID; the Makefile loads it automatically:

```sh
cp .env.example .env
```

Use the Makefile to deploy the application:

- Run `make backend` to build and deploy the AWS backend. This will run `cdk deploy`.
- Run `make frontend` to build and deploy the Next.js frontend. This will run `npm run build` and upload the static website files to an S3 bucket.

or:

- Run `make app` to deploy both

### Adding Users

Self sign-up is disabled. Create users in the Cognito console or via the CLI; they receive an email with a temporary password and set their own on first sign-in:

```sh
aws cognito-idp admin-create-user --user-pool-id <UserPoolId> --username <email> --user-attributes Name=email,Value=<email> Name=email_verified,Value=true
```

### Continuous Deployment

Pushes to `main` are deployed by the GitHub Actions workflow in `.github/workflows/deploy.yml`, which runs `make app`. It authenticates to AWS via GitHub OIDC using the role created by `GithubOidcStack`.

The GitHub OIDC identity provider (`token.actions.githubusercontent.com`) is account-wide and is not part of this project: it must already exist in the account (it is managed by a separate account baseline stack). `GithubOidcStack` only creates the deploy role that trusts it.

The role has to exist before the first workflow run, so deploy once from local (`make backend`). Afterwards the workflow keeps all stacks, including `GithubOidcStack`, up to date.

Configure the following in the GitHub repository settings (Settings → Secrets and variables → Actions):

- Secret `AWS_DEPLOY_ROLE_ARN`: the `GithubDeployRoleArn` output of `GithubOidcStack`
- Secret `IOT_CERTIFICATE_ID`: the IoT certificate ID
- Variable `AWS_REGION`: the region to deploy to, e.g. `eu-central-1`