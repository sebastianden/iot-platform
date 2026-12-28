#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { ApiStack } from "../lib/api-stack";
import { AuthStack } from "../lib/auth-stack";
import { DatabaseStack } from "../lib/database-stack";
import { IotStack } from "../lib/iot-stack";
import { WebsiteStack } from "../lib/website-stack";

const app = new cdk.App();

const { tags } = app.node.tryGetContext("general");

// Kept out of the repo: account/region come from the active AWS credentials
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;

if (!account || !region) {
  throw new Error(
    "Missing AWS account/region (configure AWS credentials)"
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
