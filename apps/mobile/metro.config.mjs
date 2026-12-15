import { join, sep } from 'node:path';
import expoMetroConfig from 'expo/metro-config';

const config = expoMetroConfig.getDefaultConfig(import.meta.dirname);
const workspacePackages = join(import.meta.dirname, '..', '..', 'packages') + sep;

function isWorkspaceSource(originPath) {
  return originPath.startsWith(workspacePackages) && !originPath.includes(`${sep}node_modules${sep}`);
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const isRelativeJs = moduleName.startsWith('.') && moduleName.endsWith('.js');

  if (isRelativeJs && isWorkspaceSource(context.originModulePath)) {
    return context.resolveRequest(context, moduleName.slice(0, -3), platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

export default config;
