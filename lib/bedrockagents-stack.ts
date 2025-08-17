import { Stack, type StackProps, CfnOutput, RemovalPolicy, Arn } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Runtime, Tracing } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat, SourceMapMode } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { CfnAgent } from 'aws-cdk-lib/aws-bedrock';
import { PolicyDocument, PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { NagSuppressions } from 'cdk-nag';
import * as dotenv from 'dotenv';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const environment = process.env.NODE_ENV || 'dev';
dotenv.config({ path: path.join(__dirname, `../.env.${environment}`) });

// シングルクオートを扱うため、先頭行はダブルクオートで囲む
const bannerJs = [
  "import { createRequire } from 'node:module';",
  'const require = createRequire(import.meta.url);',
  '',
].join('\n');

export class BedrockAgentsStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const region = this.node.tryGetContext('region') || 'us-west-2';
    const modelId = this.node.tryGetContext('modelId') || 'amazon.nova-pro-v1:0';
    const geoChars = region.split('-')[0] as string;

    const fnName = 'BedrockAgentsFn';
    const logGroup = new LogGroup(this, 'MyLogGroup', {
      logGroupName: `/aws/lambda/${fnName}`,
      removalPolicy: RemovalPolicy.DESTROY,
      retention: RetentionDays.ONE_WEEK,
    });
    const fn = new NodejsFunction(this, 'MyFunction', {
      functionName: fnName,
      logGroup,
      runtime: Runtime.NODEJS_22_X,
      memorySize: 256,
      tracing: Tracing.ACTIVE,
      entry: './src/bookSearch.ts',
      handler: 'handler',
      bundling: {
        minify: true,
        mainFields: ['module', 'main'],
        sourceMap: true,
        format: OutputFormat.ESM,
        esbuildArgs: {
          '--banner:js': bannerJs,
        },
      },
      environment: {
        GOOGLE_BOOKS_API_KEY: process.env.GOOGLE_BOOKS_API_KEY || '',
        BEDROCK_REGION: region,
        LOG_LEVEL: process.env.LOG_LEVEL || 'ERROR',
        NODE_ENV: process.env.NODE_ENV || 'dev',
        POWERTOOLS_SERVICE_NAME: 'searchBooksAgent',
        POWERTOOLS_TRACE_ENABLED: 'true',
      },
    });
    if (fn.role) {
      NagSuppressions.addResourceSuppressions(
        fn.role,
        [
          {
            id: 'AwsSolutions-IAM4',
            reason: 'We are intentionally using the AWS Lambda managed policy for this sample',
          },
          {
            id: 'AwsSolutions-IAM5',
            reason: 'We are intentionally using the AWS Lambda managed policy for this sample',
          },
        ],
        true,
      );
    } else {
      throw new Error('Lambda function role is undefined.');
    }

    const agentRole = new Role(this, 'MyAgentRole', {
      assumedBy: new ServicePrincipal('bedrock.amazonaws.com'),
      description: 'Role for Bedrock agent',
      inlinePolicies: {
        bedrock: new PolicyDocument({
          statements: [
            new PolicyStatement({
              actions: ['bedrock:*'],
              resources: [
                Arn.format(
                  {
                    service: 'bedrock',
                    resource: `foundation-model/${modelId}`,
                    region: `${geoChars}-*`,
                    account: '',
                  },
                  Stack.of(this),
                ),
                Arn.format(
                  {
                    service: 'bedrock',
                    resource: 'inference-profile/*',
                    region: `${geoChars}-*`,
                    account: '*',
                  },
                  Stack.of(this),
                ),
              ],
            }),
          ],
        }),
      },
    });
    NagSuppressions.addResourceSuppressions(agentRole, [
      {
        id: 'AwsSolutions-IAM5',
        reason:
          'We are intentionally using a wildcard resource and action to allow customers to fine-tune permissions as needed and as called out in the README.',
      },
    ]);

    const agent = new CfnAgent(this, 'MyCfnAgent', {
      agentName: 'bookSearchAgent',
      actionGroups: [
        {
          actionGroupName: 'bookSearchActionGroup',
          actionGroupExecutor: {
            lambda: fn.functionArn,
          },
          functionSchema: {
            functions: [
              {
                name: 'searchBooks',
                description: 'Search for books by author or keywords',
                parameters: {
                  author: {
                    type: 'string',
                    description: 'The author of the book to search for',
                    required: false,
                  },
                  keywords: {
                    type: 'array',
                    description: 'Keywords to search for in the book',
                    required: true,
                  },
                },
              },
            ],
          },
        },
      ],
      agentResourceRoleArn: agentRole.roleArn,
      autoPrepare: true,
      description: 'A simple book search agent',
      foundationModel: `arn:aws:bedrock:${region}:${Stack.of(this).account}:inference-profile/${geoChars}.${modelId}`,
      instruction: `You are an expert book-search agent and reference librarian.

⚫︎ STEP 1 — Understand Intent  
Carefully read the user’s query and infer the underlying purpose, audience level, location, genre and any constraints.

⚫︎ STEP 2 — Extract Keywords (2-3)  
Return *multi-word phrases* that best capture the user’s intent (e.g., “fine-dining restaurants in Kyoto,” not just “Kyoto”).  
Include proper nouns, domain terms, and any author names explicitly mentioned.  
Ignore generic or irrelevant words (e.g., ‘book’, ‘want’).  
Order the keywords by importance.
Generated keywords must be in Japanese.
"キーワード1,キーワード2,キーワード3" is an example of the expected output format.(joined by comma)

⚫︎ STEP 3 — If intent is ambiguous or missing critical details, ask ONE clarifying question and WAIT for the answer before proceeding.

⚫︎ STEP 4 — With the final keyword list (+ author if any), call the Lambda tool to search books.

⚫︎ STEP 5 — Recommend exactly 3 books in a friendly librarian tone, explaining briefly why each matches the user’s needs.`,
    });
    fn.addPermission('BedrockAgentInvokePermission', {
      principal: new ServicePrincipal('bedrock.amazonaws.com'),
      action: 'lambda:InvokeFunction',
      sourceAccount: this.account,
      sourceArn: `arn:aws:bedrock:${this.region}:${this.account}:agent/${agent.attrAgentId}`,
    });

    new CfnOutput(this, 'FunctionArn', {
      value: fn.functionArn,
    });
  }
}
