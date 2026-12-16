const { getDefaultConfig } = require("@react-native/metro-config");

// Resolve React from the app even when Metro traverses hoisted native modules.
module.exports = function mobileConfig(projectRoot) {
  const config = getDefaultConfig(projectRoot);
  const deployment = require("./public-config.cjs").forBundle(projectRoot);
  config.watchFolders = ["../node_modules", "../Shared", "../Documentation", "./common"].map((p) =>
    require("path").resolve(__dirname, p),
  );
  config.resolver.resolveRequest = (context, name, platform) => {
    if (
      deployment &&
      name === "./development.json" &&
      context.originModulePath === require("path").resolve(__dirname, "common/identity.ts")
    ) {
      return { type: "sourceFile", filePath: deployment };
    }
    if (name === "react" || name.startsWith("react/")) {
      return {
        type: "sourceFile",
        filePath: require.resolve(name, { paths: [projectRoot] }),
      };
    }
    return context.resolveRequest(context, name, platform);
  };
  return config;
};
