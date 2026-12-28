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

Configuration is kept out of the repository. The AWS account and region are taken from your active AWS credentials/profile. To use a specific profile or region, copy `.env.example` to `.env` and set them there; the Makefile loads it automatically:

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

### Deployment

There is no CI. Deploy from your machine with an AWS profile that has admin rights, e.g. `AWS_PROFILE=admin` in `.env` (see `.env.example`):

```sh
make app        # backend and frontend
make backend    # CDK stacks only
make frontend   # build and upload the website only
```