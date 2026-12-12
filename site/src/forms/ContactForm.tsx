import { SITE_FORM_COPY, SITE_FORM_LIMITS } from '@huntclub/shared/siteForms';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { Textarea } from '@huntclub/ui/components/textarea';
import { described, EmailField, TextField } from './fields';
import { SiteForm } from './SiteForm';

/** The contact page's form: name, email and message. */
export function ContactForm() {
  const form = 'contact';
  return (
    <SiteForm id={form} kind="contact" label="Send a message" done={SITE_FORM_COPY.contactDone}>
      <TextField form={form} name="name" label="Name">
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            autoComplete="name"
            maxLength={SITE_FORM_LIMITS.nameMax}
            aria-describedby={described(form, 'name')}
          />
        )}
      </TextField>
      <EmailField form={form} label="Email" />
      <TextField form={form} name="message" label="Message">
        {(id) => (
          <Textarea
            id={id}
            name="message"
            required
            rows={6}
            maxLength={SITE_FORM_LIMITS.messageMax}
            aria-describedby={described(form, 'message')}
          />
        )}
      </TextField>
      <div>
        <Button type="submit" size="lg">
          Send message
        </Button>
      </div>
    </SiteForm>
  );
}
