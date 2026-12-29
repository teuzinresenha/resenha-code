# Contribuindo com o Resenha Code

Valeu pelo interesse! O Resenha Code está em **fase de testes (beta)** e toda ajuda conta:
código, design, testes, documentação, tradução ou uma boa ideia.

## Antes de começar

- Abra uma **issue** para bugs e sugestões, ou comente em uma issue existente.
- Para mudanças maiores (novos recursos, refatorações), descreva a proposta na issue antes de
  escrever muito código — assim todo mundo alinha a direção.
- Seja respeitoso e direto nas discussões. O projeto é feito por pessoas, no tempo livre.

## Como enviar uma contribuição

1. Faça um **fork** do repositório.
2. Crie uma branch descritiva: `feat/nome-curto`, `fix/nome-curto` ou `docs/nome-curto`.
3. Faça commits pequenos e com mensagens claras (em português ou inglês).
4. Rode as verificações locais antes de abrir o PR:
   - `node --check` em arquivos `.js`/`.cjs` alterados;
   - se mexer no instalador, compile com `node tools\build-setup-resenha.cjs --out dist` (quando
     tiver a instalação base completa) ou pelo menos compile os arquivos C# com `csc.exe`.
5. Abra o **Pull Request** explicando o que mudou, por que mudou e como testar.

## Padrões do projeto

- **Interface**: textos em português do Brasil, sem emojis, com foco em clareza e acessibilidade.
- **CSS**: estilos novos da interface ficam em `overlay/renderer/resenha-os.css`; variáveis de
  tema usam o prefixo `--rs-`.
- **JavaScript**: código simples, sem dependências novas quando der para resolver com o que já
  existe. Evite loops de mutação no `MutationObserver` — sempre desconecte antes de escrever no DOM.
- **Runtime**: arquivos CommonJS em `runtime/*.cjs`; preserve a compatibilidade com Windows 10/11.
- **Sem dados pessoais**: nunca commite tokens, chaves, perfis locais, prints com dados seus ou
  caminhos com seu usuário do Windows.
- **Sem marcas antigas**: use sempre os nomes e caminhos atuais do projeto.

## Checklist do Pull Request

- [ ] Descrevi o problema e a solução.
- [ ] Testei o caminho feliz e pelo menos um caso de erro.
- [ ] Não incluí segredos, dados pessoais ou arquivos de build grandes.
- [ ] Atualizei a documentação quando necessário.
- [ ] O código segue o estilo dos arquivos vizinhos.

## Precisa de ajuda?

Abra uma issue com a tag `discussão` ou chame [@teuzinresenha](https://github.com/teuzinresenha)
no GitHub. Obrigado por fazer parte do Resenha Code!
