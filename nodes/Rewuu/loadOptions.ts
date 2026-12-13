import type { IDataObject, ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { rewuuApiRequest } from './GenericFunctions';

/** The business's forms, for the Form choices of both nodes. */
export async function getForms(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const response = await rewuuApiRequest.call(this, 'GET', '/forms', undefined, { limit: 100 });
	const forms = Array.isArray(response.data) ? (response.data as IDataObject[]) : [];
	return forms
		.map((form) => ({
			name: `${String(form.name ?? 'Form')}${form.status ? ` (${String(form.status)})` : ''}`,
			value: String(form.id),
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

interface FormChoices {
	opening_question_languages?: Array<{ id: string; name: string }>;
	tones?: Array<{ id: string; name: string }>;
	customer_name_formats?: Array<{ id: string; name: string }>;
	rule_sets?: Array<{ id: string; name: string; status?: string; all_forms?: boolean }>;
}

async function formChoices(context: ILoadOptionsFunctions): Promise<FormChoices> {
	return (await rewuuApiRequest.call(context, 'GET', '/forms/options')) as FormChoices;
}

function toOptions(entries: Array<{ id: string; name: string }> | undefined): INodePropertyOptions[] {
	return (entries ?? []).map((entry) => ({ name: entry.name, value: entry.id }));
}

export async function getOpeningQuestionLanguages(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	return toOptions((await formChoices(this)).opening_question_languages);
}

export async function getTones(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return toOptions((await formChoices(this)).tones);
}

export async function getNameFormats(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	return toOptions((await formChoices(this)).customer_name_formats);
}

export async function getRuleSets(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const sets = (await formChoices(this)).rule_sets ?? [];
	return sets.map((set) => ({
		name: `${set.name}${set.status ? ` (${set.status === 'live' ? 'Live' : 'Paused'})` : ''}${
			set.all_forms ? ' - all forms' : ''
		}`,
		value: set.id,
	}));
}
