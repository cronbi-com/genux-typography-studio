import { Select, SimpleGrid } from '@mantine/core';
import { CONTEXTS, type ContextId } from '../../core';
import { FAMILY_LABEL, type Family } from './model';
import { chooseScope, type TransferScope } from './transferScope';

export function TransferScopeFields({scope, scopes, onChange}: {
  scope: TransferScope;
  scopes: TransferScope[];
  onChange: (scope: TransferScope) => void;
}) {
  const contexts = CONTEXTS.filter(({id}) => scopes.some(item => item.ctx === id));
  const families = scopes.filter(item => item.ctx === scope.ctx);
  return (
    <SimpleGrid cols={{base:1, xs:2}}>
      <Select label="Ürün türü" allowDeselect={false} value={scope.ctx}
        data={contexts.map(({id, label}) => ({value:id, label}))}
        onChange={value => {if (value) onChange(chooseScope(scopes, {ctx:value as ContextId, family:scope.family}));}}
      />
      <Select label="Cihaz grubu" allowDeselect={false} value={scope.family}
        data={families.map(({family}) => ({value:family, label:FAMILY_LABEL[family]}))}
        onChange={value => {if (value) onChange({...scope, family:value as Family});}}
      />
    </SimpleGrid>
  );
}
