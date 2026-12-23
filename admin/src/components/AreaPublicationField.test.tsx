import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AreaPublicationField from './AreaPublicationField';

describe('area gallery approval', () => {
  it('keeps old free text out of public choices until a staff member selects a supported neighbourhood', () => {
    const onChange = vi.fn();
    const { rerender } = render(<AreaPublicationField value="Angel, N1" original="Angel, N1" fieldClass="" onChange={onChange} />);
    const select = screen.getByLabelText('Also show on a local page');
    expect(select).toHaveValue('');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText('Highgate')).not.toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(15);
    fireEvent.change(select, { target: { value: 'vve-area/angel' } });
    expect(onChange).toHaveBeenCalledWith('vve-area/angel');
    rerender(<AreaPublicationField value="vve-area/angel" original="Angel, N1" fieldClass="" onChange={onChange} />);
    expect(screen.getByRole('status')).toHaveTextContent('Angel page');
    fireEvent.change(select, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('Angel, N1');
  });

  it('can remove a local publication without changing gallery assignments', () => {
    const onChange = vi.fn();
    render(<AreaPublicationField value="vve-area/bethnal-green" original="vve-area/bethnal-green" fieldClass="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Also show on a local page'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('');
  });
});
