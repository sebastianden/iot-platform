#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { ApiStack } from "../lib/api-stack";
import { AuthStack } from "../lib/auth-stack";
import { DatabaseStack } from "../lib/database-stack";
import { GithubOidcStack } from "../lib/github-oidc-stack";
import { IotStack } from "../lib/iot-stack";
import { WebsiteStack } from "../lib/website-stack";

const app = new cdk.App();

const { tags } = app.node.tryGetContext("general");

// Kept out of the repo: account/region come from the active AWS credentials, the certificate ID from the environment
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;
const certificateId = process.env.IOT_CERTIFICATE_ID;

if (!account || !region || !certificateId) {
  throw new Error(
    "Missing AWS account/region (configure AWS credentials) or IOT_CERTIFICATE_ID environment variable"
  );
}

const databaseStack = new DatabaseStack(app, "DatabaseStack", {
  env: {
    account,
    region,
  },
  tags,
});

new IotStack(app, "IotStack", {
  env: {
    account,
    region,
  },
  tags,
  iotTable: databaseStack.iotTable,
  certificateId: certificateId,
});

const authStack = new AuthStack(app, "AuthStack", {
  env: {
    account,
    region,
  },
  tags,
});

new ApiStack(app, "ApiStack", {
  env: {
    account,
    region,
  },
  tags,
  iotTable: databaseStack.iotTable,
  userPool: authStack.userPool,
});

new WebsiteStack(app, "WebsiteStack", {
  env: {
    account,
    region,
  },
  tags,
});

new GithubOidcStack(app, "GithubOidcStack", {
  env: {
    account,
    region,
  },
  tags,
  repository: "sebastianden/iot-platform",
});
