import ts from 'typescript-eslint'
export default [
  {ignores:['dist/**','**/artifacts/**','**/cache/**','.tmp/**','**/node_modules/**']},
  ...ts.configs.recommended,
  {rules:{'@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^_'}],'no-unreachable':'error','no-debugger':'error','no-constant-binary-expression':'error'}}
]
