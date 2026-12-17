import { CustomerFeedbackSignal } from "../schema/signal";

export const sampleFeedback: CustomerFeedbackSignal[] | unknown = [
	{
		text: "Every time I try to export my dashboard to CSV it spins for about a minute and then fails with 'Request timed out (504)'. This has happened 5 times today with reports over ~10k rows. We have a board meeting tomorrow and I really need this working."
	},
	{
		text: "Just signed up and I'm honestly lost. I connected my workspace but nothing shows up, and I can't tell if I'm supposed to invite my team first or set up a project. Is there a guide somewhere? The welcome email just says 'Get started!' with no steps."
	},
	{
		text: "Love the product! It would be amazing if we could set up scheduled weekly summary emails for stakeholders who don't have logins. Right now I screenshot the dashboard every Monday and paste it into Slack, which feels very 2015."
	},
	{
		text: "lol ok so UPDATE?? still nothing!!! 😡😡 ticket #48213 \n\n--\nSent from my iPhone\n\n>> On Tue, Mar 4 Support wrote: >> Thanks for reaching out! ... [signature block] CONFIDENTIALITY NOTICE: This email ..."
	},
	{
		text: "It doesn't work"
	},
	{
		id: "fb-billing-edge-01",
		source: "ticket",
		text: "I upgraded from Starter to Pro yesterday and got charged $49 twice on my card (ending 4821), yet my workspace still says 'Free Plan - Upgrade Required' and locked our team out of exports. Fix this today or I'm disputing both charges with my bank."
	},
	{
		id: "fb-billing-edge-02",
		source: "chat",
		text: "why did you guys take money from my account again?? i thought i cancelled"
	},
	{
		source: "email",
		text: 12345
	}
];
