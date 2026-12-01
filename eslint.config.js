// Lint for the simulation's TypeScript: every export is documented (TSDoc) and declares its
// return type. Type checking stays with `tsc --noEmit`; the tests are exempt.
import jsdoc from 'eslint-plugin-jsdoc';
import tseslint from 'typescript-eslint';

const src = ['src/**/*.ts'];

export default [
  { ignores: ['dist/**', 'coverage/**', 'runs/**'] },
  { files: src, ...jsdoc.configs['flat/recommended-tsdoc-error'] },
  {
    files: src,
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'jsdoc/require-jsdoc': ['error', {
        publicOnly: true,
        require: { FunctionDeclaration: true, ClassDeclaration: true, MethodDefinition: true, ArrowFunctionExpression: true },
        contexts: ['TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration'],
      }],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      // One blank line between the description and the first tag, as TSDoc writes it.
      'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
      // TSDoc has no syntax for a destructured parameter's members (`root0.world`); such a
      // parameter is described by its type and the function's prose instead.
      'jsdoc/require-param': ['error', { checkDestructured: false, checkDestructuredRoots: false }],
      'jsdoc/check-param-names': ['error', { checkDestructured: false }],
    },
  },
];
