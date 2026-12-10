#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ArrendaStack } from '../lib/arrenda-stack';
import { getStageConfig } from '../lib/config/stage-config';

const app = new cdk.App();

const stageContext = app.node.tryGetContext('stage') as string | undefined;
const regionContext = app.node.tryGetContext('region') as string | undefined;
const config = getStageConfig(stageContext, regionContext);

const stackName = `arrenda-stack-${config.stage}`;

new ArrendaStack(app, stackName, {
  stackName,
  env: {
    account: config.account,
    region: config.region,
  },
  config,
});
