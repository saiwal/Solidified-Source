import type { RawDictionary } from "../namespaces/types";

export const addressbook: RawDictionary["addressbook"] = {
  contact_count:        "{{count}} contatos",

  // Address books
  new_addressbook:      "Novo livro de endereços",
  addressbook_name:     "Nome do livro de endereços",
  rename_addressbook:   "Renomear o livro de endereços",
  delete_addressbook:   "Excluir o livro de endereços",
  delete_addressbook_confirm:
    "Excluir este livro de endereços e todos os contatos dele? Isso não pode ser desfeito.",
  no_addressbooks:      "Ainda não existe nenhum livro de endereços.",
  create:               "Criar",
  rename:               "Renomear",

  // Import / export
  import_vcf:           "Importar vCard (.vcf)",
  importing:            "Importando…",
  import_failed:        "Não foi possível importar.",
  export_vcf:           "Exportar como vCard",

  // Cards
  new_contact:          "Novo contato",
  edit_contact:         "Editar contato",
  delete_contact:       "Excluir contato",
  delete_contact_confirm: "Excluir este contato? Isso não pode ser desfeito.",
  no_contacts:          "Ainda não existe nenhum contato neste livro de endereços.",
  search_placeholder:   "Pesquisar contatos…",
  no_search_results:    "Não foi encontrado nenhum contato correspondente à sua pesquisa.",

  // Card fields
  name:                 "Nome",
  name_required:        "É necessário inserir um nome.",
  organization:         "Organisação",
  job_title:            "Cargo",
  note:                 "Observação",
  phone:                "Telefone",
  email:                "Email",
  impp:                 "Mensageiro instantâneo",
  website:              "Website",
  address:              "Endereço",
  add_phone:            "Adicionar telefone",
  add_email:            "Adicionar email",
  add_impp:             "Adicionar mensageiro instantâneo",
  add_website:          "Adicionar website",
  add_address:          "Adicionar endereço",
  remove_field:         "Remover",

  // vCard TYPE options — values must stay CELL/HOME/WORK/OTHER
  type_unspecified:     "Não especificado",
  type_mobile:          "Celular",
  type_home:            "Residencial",
  type_work:            "Trabalho",
  type_other:           "Outro",

  // ADR components, in vCard order
  adr_po_box:           "Caixa postal",
  adr_extended:         "Apartamento, bloco, etc.",
  adr_street:           "Rua",
  adr_locality:         "Cidade",
  adr_region:           "Bairro",
  adr_postcode:         "CEP",
  adr_country:          "País",

  // Actions / status
  save:                 "Salvar",
  saving:               "Salvando…",
  cancel:               "Cancelar",
  load_error:           "Não foi possível carregar o livro de endereços.",
  save_failed:          "Não foi possível salvar.",
  delete_failed:        "Não foi possível excluir.",
};
