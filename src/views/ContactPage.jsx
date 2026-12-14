import React, { useState } from 'react';
import { Mail, Phone, MapPin, Clock, Send, CheckCircle2, Globe } from 'lucide-react';
import CTAButton from '../components/CTAButton';
import HeroBackground from '../components/HeroBackground';
import { Button, Card, TextInput, Select, Textarea } from '../ui/index.js';

const ENQUIRY_TYPES = [
  'Investment Partnership',
  'Mining Joint Venture',
  'Infrastructure Tender',
  'Digital / Technology',
  'Human Capital / Training',
  'Governance & Compliance',
  'Media & Press',
  'General Enquiry',
];

const ENQUIRY_OPTIONS = ENQUIRY_TYPES.map(t => ({ value: t, label: t }));
const LABEL_CLASS = 'text-sm font-semibold text-afrilink-fg mb-1.5 block';

export default function ContactPage({ onNavigate }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    company: '',
    phone: '',
    type: '',
    message: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = name => value => setForm({ ...form, [name]: value ?? '' });

  const handleSubmit = e => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setSubmitted(true);
    }, 1500);
  };

  return (
    <div className="min-h-screen bg-afrilink-cream text-afrilink-fg">
      {/* Page Header (navy hero; top padding clears the ~94px white header) */}
      <div className="relative pt-[150px] pb-16 bg-afrilink-navy overflow-hidden">
        <HeroBackground name="contact" />
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-afrilink-gold text-[13px] font-semibold mb-4">Reach Our Executive Team</div>
          <h1 className="font-heading text-4xl sm:text-5xl lg:text-[70px] leading-[1.1] font-semibold text-white mb-4">
            Contact <span className="text-afrilink-gold">Afrilink</span>
          </h1>
          <p className="text-white/75 text-lg lg:text-[21px] leading-[1.6] font-medium max-w-2xl">
            Whether you are an investor, government partner, media professional, or community stakeholder — we would like to hear from you.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Contact Info */}
          <div className="space-y-6">
            <div>
              <h2 className="font-heading text-2xl font-semibold text-afrilink-fg mb-6">Head Office</h2>
              <div className="space-y-5">
                {[
                  {
                    icon: MapPin,
                    label: 'Address',
                    value: 'Sandton, Johannesburg\nGauteng, South Africa',
                    color: '#F37121'
                  },
                  {
                    icon: Mail,
                    label: 'Email',
                    value: 'info@afrilink.co.za',
                    href: 'mailto:info@afrilink.co.za',
                    color: '#F18728'
                  },
                  {
                    icon: Phone,
                    label: 'Telephone',
                    value: '011 568 5357',
                    href: 'tel:+27115685357',
                    color: '#B7791F'
                  },
                  {
                    icon: Clock,
                    label: 'Office Hours',
                    value: 'Mon–Fri: 08:00–17:00 SAST\nSat: By appointment only',
                    color: '#5A5E6E'
                  },
                ].map((item, i) => (
                  <Card key={i} className="bg-afrilink-surface rounded-lg p-4 border border-afrilink-grey-light shadow-card hover:shadow-card-hover transition-shadow flex items-start gap-4">
                    <div className="w-9 h-9 rounded-md flex items-center justify-center shrink-0"
                      style={{ background: `${item.color}14`, border: `1px solid ${item.color}33` }}>
                      <item.icon className="w-4 h-4" style={{ color: item.color }} />
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-afrilink-fg-60 mb-1">{item.label}</div>
                      {item.href ? (
                        <a href={item.href} className="text-afrilink-fg text-base font-medium hover:text-afrilink-orange-strong transition-colors whitespace-pre-line">
                          {item.value}
                        </a>
                      ) : (
                        <div className="text-afrilink-fg text-base font-medium whitespace-pre-line">{item.value}</div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Botswana Office */}
            <Card className="bg-afrilink-surface rounded-lg p-5 border border-afrilink-grey-light shadow-card">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xl">🇧🇼</span>
                <div className="text-afrilink-fg text-base font-semibold">Botswana Representative Office</div>
              </div>
              <div className="text-afrilink-fg-60 text-sm leading-relaxed">
                Gaborone, Republic of Botswana<br />
                For mining and mineral tenure enquiries.
              </div>
            </Card>
          </div>

          {/* Contact Form */}
          <div className="lg:col-span-2">
            {submitted ? (
              <Card className="bg-afrilink-surface rounded-lg p-12 border border-afrilink-grey-light shadow-card flex flex-col items-center justify-center text-center h-full min-h-[500px]">
                <CheckCircle2 className="w-16 h-16 text-afrilink-orange-strong mb-6" />
                <h3 className="font-heading text-3xl font-semibold text-afrilink-fg mb-3">Message Received</h3>
                <p className="text-afrilink-fg-80 text-base leading-[1.7] max-w-md mb-8">
                  Thank you for reaching out to Afrilink Corporation. Our executive team will review your enquiry and respond within 2 business days.
                </p>
                <CTAButton variant="outline" size="md" onClick={() => setSubmitted(false)}>
                  Send Another Message
                </CTAButton>
              </Card>
            ) : (
              <Card className="bg-afrilink-surface rounded-lg p-8 border border-afrilink-grey-light shadow-card">
                <h2 className="font-heading text-2xl lg:text-3xl font-semibold text-afrilink-fg mb-6">Send an Enquiry</h2>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <TextInput
                      label="Full Name *"
                      labelClassName={LABEL_CLASS}
                      name="name"
                      value={form.name}
                      onChange={handleChange('name')}
                      isRequired
                      placeholder="Your full name"
                    />
                    <TextInput
                      label="Email Address *"
                      labelClassName={LABEL_CLASS}
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleChange('email')}
                      isRequired
                      placeholder="your@email.com"
                    />
                    <TextInput
                      label="Company / Organisation"
                      labelClassName={LABEL_CLASS}
                      name="company"
                      value={form.company}
                      onChange={handleChange('company')}
                      placeholder="Your organisation"
                    />
                    <TextInput
                      label="Phone Number"
                      labelClassName={LABEL_CLASS}
                      name="phone"
                      value={form.phone}
                      onChange={handleChange('phone')}
                      placeholder="+27 ..."
                    />
                  </div>

                  <Select
                    label="Enquiry Type"
                    labelClassName={LABEL_CLASS}
                    name="type"
                    options={ENQUIRY_OPTIONS}
                    value={form.type}
                    onChange={handleChange('type')}
                    placeholder="Select enquiry type"
                  />

                  <Textarea
                    label="Message *"
                    labelClassName={LABEL_CLASS}
                    name="message"
                    value={form.message}
                    onChange={handleChange('message')}
                    isRequired
                    rows={6}
                    placeholder="Describe your enquiry, partnership proposal, or investment interest..."
                    inputClassName="resize-none"
                  />

                  <div className="text-sm text-afrilink-fg-60 leading-relaxed">
                    By submitting this form, you consent to your personal information being processed by Afrilink Corporation (Pty) Ltd in accordance with our Privacy Policy (POPIA) for the purpose of responding to your enquiry.
                  </div>

                  <Button
                    type="submit"
                    variant="plain"
                    isDisabled={loading}
                    className={`inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full font-semibold text-base text-afrilink-navy transition-all ${
                      loading
                        ? 'bg-afrilink-orange-btn/50 cursor-wait data-[disabled]:cursor-wait'
                        : 'bg-afrilink-orange-btn hover:bg-afrilink-orange-hover shadow-card hover:shadow-card-hover'
                    }`}
                  >
                    {loading ? (
                      <><div className="w-4 h-4 border-2 border-afrilink-navy/30 border-t-afrilink-navy rounded-full animate-spin" /> Sending...</>
                    ) : (
                      <><Send className="w-4 h-4" /> Send Enquiry</>
                    )}
                  </Button>
                </form>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
