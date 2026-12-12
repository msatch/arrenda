#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ArrendaStack } from '../lib/arrenda-stack';
import { getStageConfig } from '../lib/config/stage-config';

const app = new cdk.App();

const regionContext = app.node.tryGetContext('region') as string | undefined;
const privateRdsContext = app.node.tryGetContext('privateRds') as
  | string
  | boolean
  | undefined;
const privateRds =
  privateRdsContext === true || privateRdsContext === 'true';

const config = getStageConfig({
  regionOverride: regionContext,
  privateRds,
});

const stackName = `arrenda-stack-${config.stage}`;

new ArrendaStack(app, stackName, {
  stackName,
  env: {
    account: config.account,
    region: config.region,
  },
  config,
});
