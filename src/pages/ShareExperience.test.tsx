import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEngramStore } from '../stores/engramStore';
import type { EngramItem, Person } from '../types/engram';
const {list,links}=vi.hoisted(()=>({list:vi.fn(),links:vi.fn()}));
vi.mock('../repositories',()=>({engramItemRepository:{list},transformationRepository:{listByPerson:links}}));
import ShareExperience from './ShareExperience';

const human:Person={id:1,uuid:'private-human',name:'Human vault',profile_kind:'human',created_at:'date',updated_at:'date',deleted_at:null};
const ai:Person={...human,id:2,uuid:'private-ai',name:'AI vault',profile_kind:'ai'};
const entry=(id:number,person_id:number,title:string,content:string):EngramItem=>({
  id,person_id,uuid:'secret-'+id,title,content,cloud_type:'memory',date:null,life_phase_id:null,
  created_at:'date',updated_at:'date',deleted_at:null,
});
describe('Share experience UI',()=>{
  beforeEach(()=>{
    useEngramStore.getState().reset();
    useEngramStore.setState({persons:[human,ai],activePersonId:1});
    // Simulate a mixed repository response; view and package both enforce profile ownership.
    list.mockResolvedValue([entry(1,1,'Selected memory','Family memory text'),entry(2,1,'Private note','Never share this'),entry(3,2,'AI secret','Other profile secret')]);
    links.mockResolvedValue([]);
  });
  it('defaults to nothing selected and requires a deliberate exact review before download',async()=>{
    render(<ShareExperience/>);
    await screen.findByText('Selected memory');
    expect(screen.queryByText('AI secret')).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Review exact package'})).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Name you want recipients to see'),{target:{value:'Grandad'}});
    fireEvent.click(screen.getByText('Selected memory'));
    fireEvent.click(screen.getByRole('button',{name:'Review exact package'}));
    expect(screen.getByText(/"content": "Family memory text"/)).toBeInTheDocument();
    expect(screen.queryByText(/Never share this/)).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Download selected experiences'})).toBeDisabled();
    fireEvent.click(screen.getByText(/I reviewed this exact selection/));
    expect(screen.getByRole('button',{name:'Download selected experiences'})).toBeEnabled();
    fireEvent.change(screen.getByPlaceholderText('Name you want recipients to see'),{target:{value:'Different name'}});
    expect(screen.queryByRole('button',{name:'Download selected experiences'})).not.toBeInTheDocument();
  });
  it('clears preview and selection when switching profiles',async()=>{
    render(<ShareExperience/>);
    await screen.findByText('Selected memory');
    fireEvent.change(screen.getByPlaceholderText('Name you want recipients to see'),{target:{value:'Grandad'}});
    fireEvent.click(screen.getByText('Selected memory'));
    fireEvent.click(screen.getByRole('button',{name:'Review exact package'}));
    act(()=>useEngramStore.setState({activePersonId:2}));
    await waitFor(()=>expect(screen.getByText('AI secret')).toBeInTheDocument());
    expect(screen.queryByText(/Family memory text/)).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Review exact package'})).toBeDisabled();
    expect(screen.getByText('0/100 selected')).toBeInTheDocument();
  });
});
