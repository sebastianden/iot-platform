import { aws_iam as iam, CfnOutput, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";

interface GithubOidcStackProps extends StackProps {
  repository: string;
  tags: {
    project: string;
  };
}

export class GithubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props: GithubOidcStackProps) {
    super(scope, id, props);

    const { repository } = props;
    const { project } = props.tags;

    // The GitHub OIDC provider is account-wide (one per URL), so it is created by the
    // account baseline stack, not by this project. Only the project's deploy role lives here.
    const providerArn = `arn:aws:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`;

    const role = new iam.Role(this, "GithubDeployRole", {
      roleName: `${project}-github-deploy-role`,
      assumedBy: new iam.WebIdentityPrincipal(
        providerArn,
        {
          StringEquals: {
            "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
            "token.actions.githubusercontent.com:sub": `repo:${repository}:ref:refs/heads/main`,
          },
        }
      ),
    });

    // CDK deploys by assuming the bootstrap roles, which hold the actual permissions
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      })
    );

    // Needed by frontend/set_env.sh and the S3 sync in `make frontend`
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudformation:DescribeStacks"],
        resources: ["*"],
      })
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["s3:ListBucket"],
        resources: [`arn:aws:s3:::${project}-website`],
      })
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
        resources: [`arn:aws:s3:::${project}-website/*`],
      })
    );

    new CfnOutput(this, "GithubDeployRoleArn", {
      value: role.roleArn,
    });
  }
}
