import { CfnResource, IAspect, TagManager, Tags } from 'aws-cdk-lib';
import { IConstruct } from 'constructs';

function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

/**
 * CDK Aspect that ensures every taggable CloudFormation resource inside
 * `ArrendaStack` carries `"Name": "arrenda-stack-{resource_name}"`.
 *
 * Uses priority 150 so explicit per-resource Name tags (priority 200)
 * always win while every secondary resource (subnets, route tables, IGW,
 * security groups, parameter groups, etc.) is automatically covered.
 */
export class ResourceNameTagger implements IAspect {
  public visit(node: IConstruct): void {
    if (!(node instanceof CfnResource)) {
      return;
    }
    if (!TagManager.isTaggable(node)) {
      return;
    }

    const rawId =
      node.node.id === 'Resource' && node.node.scope
        ? node.node.scope.node.id
        : node.node.id;

    const resourceName = toKebabCase(rawId) || 'resource';
    Tags.of(node).add('Name', `arrenda-stack-${resourceName}`, {
      priority: 150,
    });
  }
}
