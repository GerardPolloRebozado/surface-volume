const { before } = require('@nestjs/swagger/plugin');
const nestCli = require('../nest-cli.json');

const swaggerPlugin = nestCli.compilerOptions.plugins.find(
  (plugin) => plugin.name === '@nestjs/swagger',
);

module.exports.name = 'nestjs-swagger-transformer';
module.exports.version = 1;
module.exports.factory = (compilerInstance) =>
  before(swaggerPlugin.options, compilerInstance.program);
