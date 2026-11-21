const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load } = require('./load-ts.cjs');
const recipients = load(path.join(__dirname, '../src/features/mail/recipients.ts'));
const writing = load(path.join(__dirname, '../src/features/mail/mail-writing.ts'));

test('recipient completion preserves quoted names, other recipients and editing position', () => {
  const value='"Doe, Jane" <jane@example.test>, ан; next@example.test';
  const selected=recipients.completeRecipient(value,value.indexOf('ан')+2,'anna@example.test');
  assert.equal(selected.value,'"Doe, Jane" <jane@example.test>, anna@example.test; next@example.test');
  assert.equal(recipients.normalizeRecipients(selected.value),'"Doe, Jane" <jane@example.test>, anna@example.test, next@example.test');
  assert.equal(recipients.normalizeRecipients(recipients.completeRecipient('ан',2,'anna@example.test').value),'anna@example.test');
});
test('greeting and signature surround new content, precede quotes, and leave drafts intact', () => {
  const preferences={greeting:'Здравствуйте!',signature:'С уважением,\nИван',newMessages:true,replies:true};
  const body='<p>Текст письма</p>', quote='<blockquote>Исходное письмо</blockquote>';
  const fresh=writing.composeOpening(body,preferences,'new');
  assert.ok(fresh.indexOf('Здравствуйте') < fresh.indexOf(body));
  assert.ok(fresh.indexOf(body) < fresh.indexOf('С уважением'));
  assert.equal(writing.composeOpening(fresh,preferences,'draft'),fresh);
  const reply=writing.composeOpening(quote,preferences,'reply');
  assert.ok(reply.indexOf('С уважением') < reply.indexOf(quote));
  assert.equal(writing.composeOpening(quote,{...preferences,replies:false},'reply'),quote);
  assert.equal(writing.writingPartHTML('<script>alert(1)</script>','signature').includes('<script>'),false);
});
